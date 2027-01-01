//! What an agent is told, with the words of who said it.

use kernel::ids::RunId;
use sqlx::PgConnection;

use super::store;
use crate::{
    decisions,
    history::{self, Quote},
    issues::{self, Saved},
};

pub(super) struct Message {
    pub(super) sentence: &'static str,
    /// None also when the run said nothing.
    pub(super) quote: Option<String>,
}

pub(super) async fn messages(db: &mut PgConnection, saved: &Saved) -> sqlx::Result<Vec<Message>> {
    let mut messages = Vec::new();
    for history::Message { sentence, quote } in issues::waiting(&mut *db, saved).await? {
        let quote = match quote {
            Some(Quote::Run(run)) if may_read(saved, run) => store::summary(&mut *db, run).await?,
            Some(Quote::Refusal(version)) => {
                Some(decisions::merge_refusal(&mut *db, saved.id, &version).await?)
            }
            Some(Quote::Run(_)) | None => None,
        };
        messages.push(Message { sentence, quote });
    }
    Ok(messages)
}

fn may_read(saved: &Saved, run: RunId) -> bool {
    let run = saved.issue.run(run);
    run.is_some_and(|run| !run.job.facts().is_secret)
}
