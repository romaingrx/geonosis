use api::runs::{Assignment, Work};
use kernel::{
    ids::RunId,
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
    decisions, goals, issues,
    keys::Key as _,
    moments::timestamp,
    products::Product,
    wire::{code, run_agent, run_job},
};

#[derive(Debug, Error)]
pub enum AssignmentError {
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
    ///
    /// # Errors
    ///
    /// Returns an error when the caller does not work on this run now, or when core has
    /// nothing to give out for it.
    pub async fn assignment(
        &self,
        product: &Product,
        run: RunId,
        now: Moment,
    ) -> Result<Assignment, AssignmentError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        self.check_open(&locked, now).map_err(HandInError::from)?;
        let (Job::Build { base }, Some(issue)) = (&locked.run.job, locked.issue) else {
            return Err(AssignmentError::NoWork);
        };
        let db = change.connection();
        let agent = store::agent_at_work(&mut *db, run)
            .await?
            .ok_or(AssignmentError::NoWork)?;

        let planned = issues::planned(&mut *db, issue).await?;
        let saved = issues::lock(&mut *db, product, planned.number)
            .await?
            .ok_or(HandInError::NotFound)?;
        if !saved.issue.has_approved_goal() {
            return Err(AssignmentError::Unapproved);
        }
        let goal = match saved.goal {
            Some(goal) => goals::find(&mut *db, goal).await?,
            None => None,
        };
        let brief = Brief {
            title: planned.title,
            goal,
            covers: planned.covers.0,
            map_change: planned.map_change.map_or_default(|map| map.0),
            setback: match saved.issue.setback() {
                Some(setback) => Some(reason(db, &saved, setback).await?),
                None => None,
            },
        };
        Ok(Assignment {
            run: run.uuid(),
            job: run_job(&locked.run.job),
            code: code(base),
            work: Work::Prompt {
                agent: run_agent(&locked.run.job, agent).ok_or(AssignmentError::NoWork)?,
                prompt: brief.prompt()?,
            },
            expires_at: timestamp(locked.run.expires_at)?,
        })
    }
}

/// Adds what the reviewer, the builder before or a person said.
async fn reason(
    db: &mut PgConnection,
    saved: &issues::Saved,
    setback: Setback,
) -> sqlx::Result<Reason> {
    Ok(match setback {
        Setback::Build(run) => Reason::Build(store::summary(db, run).await?),
        Setback::Review(run) => Reason::Review(store::summary(db, run).await?),
        Setback::Refused => Reason::Refused(decisions::merge_refusal(db, saved.id).await?),
        Setback::HiddenChecks => Reason::HiddenChecks,
        Setback::LiveCheck => Reason::LiveCheck,
        Setback::Conflict => Reason::Conflict,
        Setback::SameMap => Reason::SameMap,
    })
}
