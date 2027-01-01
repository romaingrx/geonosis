//! The runs of an issue, as people see them.

use api::{products::ProductName as WireProduct, runs as wire, times::Timestamp};
use kernel::{
    ids::IssueId,
    issues::IssueState,
    products::ProductName,
    runs::{Outcome, Place, Run, Status},
};
use sqlx::PgExecutor;

use super::store::{self, Words};
use crate::{keys::Key as _, numbers::IssueNumber, wire::run_job};

/// The issue that the runs belong to.
pub(crate) struct About<'a> {
    pub(crate) issue: IssueId,
    pub(crate) number: IssueNumber,
    pub(crate) product: &'a ProductName,
    pub(crate) state: IssueState,
}

/// In the order of `runs`.
pub(crate) async fn details(
    db: impl PgExecutor<'_>,
    runs: &[Run],
    about: &About<'_>,
) -> sqlx::Result<Vec<wire::Run>> {
    let mut words = store::words(db, about.issue).await?;
    runs.iter()
        .map(|run| {
            let words = words
                .remove(&run.id)
                .ok_or_else(|| sqlx::Error::Decode("a run is gone".into()))?;
            Ok(about.run(run, words))
        })
        .collect()
}

impl About<'_> {
    fn run(&self, run: &Run, words: Words) -> wire::Run {
        let is_shown = self.state.shows_words_of(&run.job);
        wire::Run {
            id: run.id.uuid(),
            product: WireProduct(self.product.as_str().to_owned()),
            issue: Some(wire::RunIssue {
                number: self.number.get(),
                attempt: words.attempt,
            }),
            job: run_job(&run.job),
            place: match run.place {
                Place::Pod => wire::Place::Pod,
                Place::Core => wire::Place::Core,
                Place::Local(_) => wire::Place::Local {
                    login: words.person,
                },
            },
            status: status(&run.status),
            // No run saves its agent yet.
            agent: None,
            model_answered: words.model_answered.filter(|_| is_shown),
            cost_micro_usd: words.cost_micro_usd,
            summary: words.summary.map(|text| {
                if is_shown {
                    wire::RunSummary::Shown { text }
                } else {
                    wire::RunSummary::Hidden
                }
            }),
            created_at: Timestamp(words.created_at),
        }
    }
}

const fn status(status: &Status) -> wire::RunStatus {
    match status {
        Status::Asked => wire::RunStatus::Asked,
        Status::Started => wire::RunStatus::Started,
        Status::Ended(Outcome::Passed(_)) => wire::RunStatus::Passed,
        Status::Ended(Outcome::Failed) => wire::RunStatus::Failed,
        Status::Ended(Outcome::WrongCheck) => wire::RunStatus::WrongCheck,
        Status::Ended(Outcome::Broken(_)) => wire::RunStatus::Broken,
        Status::Ended(Outcome::Stopped) => wire::RunStatus::Stopped,
    }
}
