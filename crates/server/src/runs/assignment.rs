use api::{
    runs::{Agent, Assignment, Role, Work},
    times::Timestamp,
};
use kernel::{
    ids::{IssueId, RunId},
    runs::{Job, Moment},
    steps::Setback,
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    HandInError, Runs,
    prompt::{Brief, Reason},
    store,
};
use crate::{
    decisions, issues,
    keys::Key as _,
    moments::timestamp,
    products::Product,
    wire::{code, run_job},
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
    ) -> Result<Assignment, AssignmentError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        self.check_open(&locked, now).map_err(HandInError::from)?;
        let (Job::Build { base }, Some(issue), Some(agent)) =
            (&locked.run.job, locked.issue, locked.agent)
        else {
            return Err(AssignmentError::NoWork);
        };
        let db = change.connection();

        let planned = issues::planned(&mut *db, issue).await?;
        let saved = issues::lock(&mut *db, product, planned.number)
            .await?
            .ok_or(HandInError::NotFound)?;
        if !saved.issue.has_approved_goal() {
            return Err(AssignmentError::Unapproved);
        }
        let setback = match saved.issue.setback() {
            Some(setback) => Some(reason(db, issue, setback).await?),
            None => None,
        };
        let brief = Brief {
            title: planned.title,
            goal: saved.goal,
            covers: planned.covers.0,
            map_change: planned.map_change.map_or_default(|map| map.0),
            setback,
        };
        Ok(Assignment {
            run: run.uuid(),
            job: run_job(&locked.run.job),
            code: code(base),
            work: Work::Prompt {
                agent: Agent {
                    role: Role::Builder,
                    harness: agent.harness,
                    provider: agent.provider,
                    model: agent.model,
                    effort: agent.effort,
                },
                prompt: brief.prompt()?,
            },
            expires_at: Timestamp(timestamp(locked.run.expires_at)?),
        })
    }
}

/// Adds what the reviewer, the builder before or a person said.
async fn reason(db: &mut PgConnection, issue: IssueId, setback: Setback) -> sqlx::Result<Reason> {
    Ok(match setback {
        Setback::Build(run) => Reason::Build(store::summary(db, run).await?),
        Setback::Review(run) => Reason::Review(store::summary(db, run).await?),
        Setback::Refused(version) => {
            Reason::Refused(decisions::merge_refusal(db, issue, &version).await?)
        }
        Setback::HiddenChecks => Reason::HiddenChecks,
        Setback::LiveCheck => Reason::LiveCheck,
        Setback::Conflict => Reason::Conflict,
        Setback::SameMap => Reason::SameMap,
    })
}
