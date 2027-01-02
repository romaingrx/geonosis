//! The runs of an issue, as people see them.

use std::io;

use api::{products::ProductName as WireProduct, runs as wire, times::Timestamp};
use kernel::{
    ids::IssueId,
    issues::IssueState,
    products::ProductName,
    runs::{Outcome, Place, Run, Status},
};
use sqlx::PgExecutor;
use thiserror::Error;

use super::{
    conversation,
    store::{self, Words},
};
use crate::{
    conversations::Conversations,
    documents::VersionNumber,
    journal::Extent,
    keys::Key as _,
    numbers::IssueNumber,
    wire::{run_agent, run_job},
};

/// The issue that the runs belong to.
pub(crate) struct About<'a> {
    pub(crate) issue: IssueId,
    pub(crate) number: IssueNumber,
    pub(crate) product: &'a ProductName,
    pub(crate) state: IssueState,
}

#[derive(Debug, Error)]
pub(crate) enum DetailsError {
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("cannot read the conversations: {0}")]
    Conversations(#[from] io::Error),
}

/// In the order of `runs`.
pub(crate) async fn details(
    db: impl PgExecutor<'_>,
    conversations: &Conversations,
    runs: &[Run],
    about: &About<'_>,
) -> Result<Vec<wire::Run>, DetailsError> {
    let mut words = store::words(db, about.issue).await?;
    let mut details = Vec::new();
    for run in runs {
        let words = words
            .remove(&run.id)
            .ok_or_else(|| sqlx::Error::Decode("a run is gone".into()))?;
        let extent = conversations.extent(run.id).await?;
        details.push(about.run(run, words, extent));
    }
    Ok(details)
}

impl About<'_> {
    fn run(&self, run: &Run, words: Words, extent: Option<Extent>) -> wire::Run {
        let is_shown = self.state.shows_words_of(&run.job);
        let role = run.job.facts().role;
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
            agent: role
                .zip(words.agent)
                .map(|(role, agent)| run_agent(role, agent)),
            setup: words
                .setup
                .zip(words.agents)
                .zip(role)
                .and_then(|((version, agents), role)| {
                    Some(wire::RunSetup {
                        version: version.get(),
                        agent: agents.of(role)?.name.clone(),
                    })
                }),
            model_answered: words.model_answered.filter(|_| is_shown),
            cost_micro_usd: words.cost_micro_usd,
            summary: words.summary.map(|text| {
                if is_shown {
                    wire::RunSummary::Shown {
                        text,
                        can_be_quoted: run.can_be_quoted(),
                    }
                } else {
                    wire::RunSummary::Hidden
                }
            }),
            conversation: role.map(|_| conversation::summary(extent, is_shown)),
            description: words.description.map(VersionNumber::get),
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
