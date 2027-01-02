use std::convert::Infallible;

use api::documents::Markdown;
use kernel::{
    authorization::Action,
    characters::is_hidden_in_prose,
    ids::{DocumentId, IssueId},
};
use sqlx::PgExecutor;
use thiserror::Error;

use crate::documents::{self, Content, Kind, Version, VersionNumber};

/// What an issue is about, in the words of people.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Description(Markdown);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidDescription {
    #[error("a description has at most {} characters", Description::MAX_CHARACTERS)]
    TooLong,
    #[error("the description has a character that a person cannot see")]
    Hidden,
}

impl Description {
    pub const MAX_CHARACTERS: usize = 50_000;

    /// # Errors
    ///
    /// Returns an error when the text is too long, or a person cannot see all of it.
    pub fn parse(content: Markdown) -> Result<Self, InvalidDescription> {
        if content.text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidDescription::TooLong)
        } else if content.text.contains(is_hidden_in_prose) {
            Err(InvalidDescription::Hidden)
        } else {
            Ok(Self(content))
        }
    }
}

impl Content for Description {
    const KIND: Kind = Kind::Description;
    const WRITE: Action = Action::WriteIssue;

    type Saved = Markdown;
    type Refused = Infallible;

    fn saved(&self) -> &Markdown {
        &self.0
    }

    fn follows(&self, _: Option<&Markdown>, _: VersionNumber) -> Result<(), Infallible> {
        Ok(())
    }
}

/// An issue and its description have one id.
pub(super) const fn document(issue: IssueId) -> DocumentId {
    DocumentId::new(issue.get())
}

/// For a page or a new run. Somebody can save another one right afterwards.
pub(crate) async fn description(
    db: impl PgExecutor<'_>,
    issue: IssueId,
) -> sqlx::Result<Version<Markdown>> {
    documents::newest::<Description>(db, document(issue)).await
}

pub(crate) async fn description_at(
    db: impl PgExecutor<'_>,
    issue: IssueId,
    number: VersionNumber,
) -> sqlx::Result<Markdown> {
    documents::at::<Description>(db, document(issue), number).await
}
