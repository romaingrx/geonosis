//! How something outside becomes work.

use std::{collections::BTreeMap, error::Error, fmt};

use async_trait::async_trait;
use kernel::products::ProductName;
use serde::Serialize;
use thiserror::Error;
use time::OffsetDateTime;

/// A short name from outside, such as a login, a branch or an id. A stranger can choose
/// it, so an agent must read it as data and never as an instruction. Without spaces and
/// special characters, it cannot hold a message or hidden text.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(transparent)]
pub struct Name(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error(
    "a name from outside has 1 to {} letters, digits or .-_/:@#+[]",
    Name::MAX_CHARACTERS
)]
pub struct InvalidName;

/// The history keeps the data of an event forever, and agents read it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Detail {
    Number(i64),
    Yes(bool),
    Name(Name),
}

/// Something that happened outside, with the fields of `CloudEvents`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Event {
    /// The same when the source sends the event again.
    pub id: Name,
    /// Such as `github.pull_request.merged`.
    pub kind: Name,
    /// The shape of `data`. It rises when the shape changes.
    pub version: i32,
    pub product: Option<ProductName>,
    /// What it is about, such as `pull_request/12`.
    pub subject: Name,
    pub time: OffsetDateTime,
    /// The account that caused it. It has no rights in Geonosis.
    pub account: Option<Name>,
    pub data: BTreeMap<&'static str, Detail>,
}

/// What a source had to tell since the last time.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Batch {
    /// From old to new. It can hold an event that was read before.
    pub events: Vec<Event>,
    /// Where the source continues. It moves also when there are no events, and core
    /// saves it after all of them, so that a restart in between reads them again.
    pub cursor: String,
}

impl Name {
    pub const MAX_CHARACTERS: usize = 200;

    /// # Errors
    ///
    /// Returns an error when the text could be more than a name.
    pub fn parse(text: &str) -> Result<Self, InvalidName> {
        let is_plain = |byte: u8| byte.is_ascii_alphanumeric() || b".-_/:@#+[]".contains(&byte);
        if (1..=Self::MAX_CHARACTERS).contains(&text.len()) && text.bytes().all(is_plain) {
            Ok(Self(text.to_owned()))
        } else {
            Err(InvalidName)
        }
    }
}

impl fmt::Display for Name {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[derive(Debug, Error)]
pub enum SourceError {
    #[error("cannot reach the source: {0}")]
    Unreachable(#[source] Box<dyn Error + Send + Sync>),
    #[error("the source sent something unexpected: {0}")]
    Unreadable(#[source] Box<dyn Error + Send + Sync>),
}

/// A system that Geonosis listens to, such as a code host, a tracker or a clock.
///
/// Core asks for the events again and again. A message from the system can make it ask
/// sooner, so a message that is lost loses nothing.
#[async_trait]
pub trait Source: Send + Sync {
    /// Permanent, because the saved events carry it.
    fn name(&self) -> &'static str;

    /// Without a cursor, it starts with what happens from now on.
    async fn read(&self, cursor: Option<&str>) -> Result<Batch, SourceError>;
}

/// Decides what an event leads to. The same event always gives the same answer.
pub trait Rule: Send + Sync {
    fn react(&self, source: &str, event: &Event) -> Vec<Reaction>;
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reaction {
    /// Checks the running product.
    RunCheck { product: ProductName },
    /// Opens an issue, unless one is open for the same problem.
    OpenIssue {
        product: ProductName,
        problem: Name,
        /// Written by the rule, not by the outside.
        title: String,
    },
    AskPerson {
        product: ProductName,
        question: String,
    },
    /// Something that an issue waits for may have changed.
    LookAgain { subject: Name },
}
