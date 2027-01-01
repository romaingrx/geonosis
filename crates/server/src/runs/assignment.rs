use api::{
    maps::version,
    runs::{Agent, Assignment, RunResult, Work},
    times::Timestamp,
};
use kernel::{
    ids::{IssueId, RunId},
    proofs::weaknesses,
    runs::{Job, Moment, Role, Start},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    HandInError, Runs,
    messages::messages,
    prompt::{
        BuildBrief, ChecksBrief, PlanBrief, ReviewBrief, Section, Wanted, Weak, comments_section,
    },
    results, store,
};
use crate::{
    comments::{self, Parts},
    decisions,
    goals::Goal,
    issues::{self, Planned},
    keys::Key as _,
    moments::date_time,
    products::Product,
    reconciler::{OutsideError, ProductPods},
    wire::{code, repo_commit, run_job, run_role},
};

#[derive(Debug, Error)]
pub(crate) enum AssignmentError {
    /// Who may hand in may also ask for the work.
    #[error(transparent)]
    NotAtWork(#[from] HandInError),
    #[error("core has no work for this run to ask for")]
    NoWork,
    #[error("the goal changed, and nobody approved it yet")]
    Unapproved,
    #[error("the pod of the product has no address yet")]
    NoAddress,
    #[error(transparent)]
    Outside(#[from] OutsideError),
    #[error("the map cannot be written as JSON: {0}")]
    Map(#[from] serde_json::Error),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl Runs {
    /// What to do in this run. It changes nothing, so the run can ask again.
    pub(crate) async fn assignment(
        &self,
        product: &Product,
        run: RunId,
        now: Moment,
        product_pods: &dyn ProductPods,
    ) -> Result<Assignment, AssignmentError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        self.check_open(&locked, now).map_err(HandInError::from)?;
        let (Some(start), Some(issue)) = (locked.run.start_commits(), locked.issue) else {
            return Err(AssignmentError::NoWork);
        };
        let checks_repo = &product.checks_repo;
        let mut start = code(start);
        start.retain(|one| one.repo.0 != checks_repo.as_str());
        let checks = locked.run.may_read(checks_repo, checks_repo);
        let checks = checks.map(|commit| repo_commit(checks_repo, &commit));
        let to_read = match locked.run.job.start() {
            Start::BaseOf(built) => code(&built.head()),
            Start::Main | Start::MainAndChecks | Start::At(_) | Start::Nothing => Vec::new(),
        };
        let work = if let Some(tried) = locked.run.job.checks() {
            let written = store::written(change.connection(), issue, tried).await?;
            // Kubernetes can be slow, and nobody should wait for this run meanwhile.
            drop(change);
            let address = product_pods.address(run).await?;
            let address = address.ok_or(AssignmentError::NoAddress)?;
            Work::Check {
                address: format!("http://{address}"),
                names: written.checks.into_iter().map(|one| one.name).collect(),
            }
        } else {
            let (Some(agent), Some(role)) = (locked.agent, locked.run.job.facts().role) else {
                return Err(AssignmentError::NoWork);
            };
            Work::Prompt {
                agent: Agent {
                    role: run_role(role),
                    harness: agent.harness,
                    provider: agent.provider,
                    model: agent.model,
                    effort: agent.effort,
                },
                prompt: prompt(change.connection(), product, issue, &locked.run.job, role).await?,
            }
        };
        Ok(Assignment {
            run: run.uuid(),
            job: run_job(&locked.run.job),
            code: start,
            checks,
            change: to_read,
            work,
            expires_at: Timestamp(date_time(locked.run.expires_at)?),
        })
    }
}

async fn prompt(
    db: &mut PgConnection,
    product: &Product,
    issue: IssueId,
    job: &Job,
    role: Role,
) -> Result<String, AssignmentError> {
    let planned = issues::planned(&mut *db, issue).await?;
    let saved = issues::lock(&mut *db, product, planned.number)
        .await?
        .ok_or(HandInError::NotFound)?;
    if !saved.issue.has_approved_goal() {
        return Err(AssignmentError::Unapproved);
    }
    let comments = said(&mut *db, issue, &planned, saved.goal.as_ref(), role).await?;
    match job {
        Job::Plan => {
            let brief = PlanBrief {
                title: planned.title,
                goal: saved.goal.as_ref().ok_or(AssignmentError::NoWork)?,
                repos: &product.repos,
                planned: version(&planned.map_change.map_or_default(|map| map.0))?,
                refusals: decisions::map_refusals(db, issue).await?,
                comments,
            };
            Ok(brief.prompt())
        }
        Job::Build { .. } => {
            let messages = messages(db, &saved).await?;
            let brief = BuildBrief {
                wanted: Wanted {
                    planned,
                    goal: saved.goal,
                },
                comments,
                messages,
            };
            Ok(brief.prompt()?)
        }
        Job::Review { change } => {
            let brief = ReviewBrief {
                wanted: Wanted {
                    planned,
                    goal: saved.goal,
                },
                change,
                comments,
            };
            Ok(brief.prompt()?)
        }
        Job::WriteChecks { .. } => {
            let brief = ChecksBrief {
                title: planned.title,
                goal: saved.goal.as_ref().ok_or(AssignmentError::NoWork)?,
                covers: &planned.covers.0,
                repos: &product.repos,
                comments,
                weak: weak(db, issue).await?,
                refusals: decisions::checks_refusals(db, issue).await?,
            };
            Ok(brief.prompt())
        }
        Job::TryChecks { .. }
        | Job::Check { .. }
        | Job::Combine { .. }
        | Job::Land(_)
        | Job::LiveCheck => Err(AssignmentError::NoWork),
    }
}

/// The open comments that this agent may read.
async fn said(
    db: &mut PgConnection,
    issue: IssueId,
    planned: &Planned,
    goal: Option<&Goal>,
    role: Role,
) -> Result<Section, AssignmentError> {
    let parts = match role {
        Role::Planner => Parts::of_issue(planned, goal),
        Role::Checker | Role::Builder | Role::Reviewer => Parts::of_change(planned, goal),
    };
    let mut comments = comments::open(db, issue).await?;
    comments.retain(|comment| comment.part().is_read_by(role));
    Ok(comments_section(&comments, &parts)?)
}

/// None when the last trial was good.
async fn weak(db: &mut PgConnection, issue: IssueId) -> Result<Option<Weak>, AssignmentError> {
    let Some(last) = store::weak_checks(&mut *db, issue).await? else {
        return Ok(None);
    };
    let RunResult::Tried { checks, mistakes } = last.report else {
        return Ok(Some(Weak::Untried {
            reason: last.summary,
        }));
    };
    let written = store::written(db, issue, &last.checks).await?;
    let trial = results::trial(&checks, &mistakes, &written).map_err(HandInError::from)?;
    Ok(Some(Weak::Tried {
        weaknesses: weaknesses(&written.covers, &trial),
        checks: trial.checks,
    }))
}
