//! What happened to an issue, as its next builder reads it.

use std::iter;

use sqlx::PgConnection;

use super::{
    IssueFact, Saved,
    feed::{Fact, missing, subjects},
};
use crate::{
    decisions,
    history::{self, Message},
    wire::run_job,
};

/// From old to new, since the last attempt was over. What came before says nothing about the
/// next one.
pub(crate) async fn waiting(db: &mut PgConnection, saved: &Saved) -> sqlx::Result<Vec<Message>> {
    let decisions = decisions::of_issue(&mut *db, saved.id, saved.issue.state).await?;
    let runs = saved.issue.runs.iter();
    let subjects = subjects(
        saved.number,
        runs.map(|run| (run.id, run_job(&run.job))),
        decisions.into_keys(),
        // They count until somebody resolves them, so each prompt reads the open ones itself.
        iter::empty(),
    );
    let names: Vec<_> = subjects.keys().cloned().collect();
    let mut waiting = Vec::new();
    for past in history::page(db, &names, None, None).await? {
        let about = subjects.get(&past.subject).copied();
        let fact = about.ok_or_else(missing)?.fact(&past)?;
        if matches!(fact, Fact::Issue(IssueFact::WentBack { .. })) {
            break;
        }
        waiting.extend(fact.told());
    }
    waiting.reverse();
    Ok(waiting)
}
