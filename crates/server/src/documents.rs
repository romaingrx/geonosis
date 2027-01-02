//! Every text that people edit, with each version that was saved. What a text is for
//! depends on this module, and this module knows none of them.

mod service;
mod store;

use std::error::Error;

use kernel::{authorization::Action, ids::DocumentId, products::ProductName};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use time::OffsetDateTime;

pub use self::service::{DocumentError, Documents, SaveError};
pub(crate) use self::{
    service::create,
    store::{all, at, is_visible, keep, lock, newest, newest_of},
};
use crate::{
    history::{FromTo, Message, Subject},
    keys::Key as _,
    people::Login,
};

/// Every kind of text that people edit.
#[derive(Clone, Copy, Debug, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "document_kind", rename_all = "snake_case")]
pub enum Kind {
    Goal,
    Description,
}

/// Content that is valid by itself, for one kind of document.
pub trait Content: Send + Sync {
    const KIND: Kind;
    /// What a caller needs to be allowed to save it.
    const WRITE: Action;

    /// A JSON object. No version is ever rewritten, so its shape can only grow.
    type Saved: DeserializeOwned + PartialEq + Send + Serialize + Sync + Unpin + 'static;
    type Refused: Error;

    fn saved(&self) -> &Self::Saved;

    /// Whether it can be version `number`, after the content `before`.
    ///
    /// # Errors
    ///
    /// Returns an error when it changes something that has to stay.
    fn follows(
        &self,
        before: Option<&Self::Saved>,
        number: VersionNumber,
    ) -> Result<(), Self::Refused>;
}

/// Counts the versions of a document, also the small changes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, sqlx::Type)]
#[sqlx(transparent)]
pub struct VersionNumber(i32);

impl VersionNumber {
    pub const FIRST: Self = Self(1);

    #[must_use]
    pub const fn new(number: i32) -> Self {
        Self(number)
    }

    #[must_use]
    pub const fn get(self) -> i32 {
        self.0
    }

    pub(crate) const fn next(self) -> Self {
        Self(self.0.saturating_add(1))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Version<T> {
    pub number: VersionNumber,
    pub content: T,
}

/// A version without its content.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Listed {
    pub number: VersionNumber,
    pub by: Login,
    pub at: OffsetDateTime,
}

/// A version with its content as it was saved.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stored {
    pub info: Listed,
    pub kind: Kind,
    pub content: serde_json::Value,
}

/// A document without its content.
pub(crate) struct Head {
    pub(crate) kind: Kind,
    pub(crate) product: ProductName,
    newest: VersionNumber,
}

impl Head {
    pub(crate) fn has(&self, version: VersionNumber) -> bool {
        (VersionNumber::FIRST..=self.newest).contains(&version)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum DocumentFact {
    /// The document keeps the content of both.
    #[serde(rename = "document.saved")]
    Saved { version: FromTo<i32> },
}

impl DocumentFact {
    const fn saved(from: VersionNumber, to: VersionNumber) -> Self {
        Self::Saved {
            version: FromTo {
                from: from.get(),
                to: to.get(),
            },
        }
    }
}

impl Subject for DocumentId {
    type Fact = DocumentFact;

    const KIND: &'static str = "document";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    fn told(fact: &DocumentFact) -> Option<Message> {
        match fact {
            DocumentFact::Saved { .. } => None,
        }
    }
}
