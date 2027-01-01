use kernel::{approvals::Version, ids::RunId, products::ProductName};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;
use uuid::Uuid;

use crate::{columns::json, keys::Key};

/// The id of an object that the history is about.
///
/// It names the one type of all facts about such an object. So whoever reads them with a
/// `match` misses none, and a new one does not compile before each reader knows it.
pub trait Subject: Copy {
    /// An enum with `#[serde(tag = "type", content = "data")]`. A fact holds ids, kinds and
    /// numbers. Text that somebody wrote stays in its own table, and the fact names its row.
    type Fact: Serialize + DeserializeOwned;
    /// Such as `issue`.
    const KIND: &'static str;
    /// Saved facts are never rewritten. When the shape of one changes, raise it and keep
    /// reading the versions before it, or no older history loads.
    const VERSION: i32;

    fn id(self) -> String;

    /// None when no agent may read about it. A new fact does not compile before it is here.
    /// The next builder gets what is told about its issue, its runs and its questions.
    fn told(fact: &Self::Fact) -> Option<Message>;

    /// How the history names it, such as `issue/12`.
    fn name(self) -> String {
        format!("{}/{}", Self::KIND, self.id())
    }
}

/// What an agent reads about something that happened.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Message {
    pub sentence: &'static str,
    /// Somebody's own words about it, which are data for the agent.
    pub quote: Option<Quote>,
}

/// Names what was said, because no fact holds it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Quote {
    Run(RunId),
    /// Why a person refused to merge this version.
    Refusal(Version),
}

impl Message {
    pub(crate) const fn new(sentence: &'static str) -> Self {
        Self {
            sentence,
            quote: None,
        }
    }

    pub(crate) const fn quoting(sentence: &'static str, quote: Quote) -> Self {
        Self {
            sentence,
            quote: Some(quote),
        }
    }
}

/// A value before and after a change.
#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
pub struct FromTo<A, B = A> {
    pub(crate) from: A,
    pub(crate) to: B,
}

impl FromTo<Uuid> {
    pub(crate) fn ids<K: Key>(from: K, to: K) -> Self {
        Self {
            from: from.uuid(),
            to: to.uuid(),
        }
    }
}

/// A fact and what it is about. The [`Change`](super::Change) knows who caused it.
#[derive(Clone, Debug)]
pub struct Entry {
    pub(super) product: Option<ProductName>,
    pub(super) subject: String,
    pub(super) version: i32,
    pub(super) fact: SavedFact,
}

/// A fact, as the columns `type` and `data` hold it.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub(super) struct SavedFact {
    #[serde(rename = "type")]
    pub(super) name: String,
    /// Null for a fact that says nothing more.
    #[serde(default)]
    pub(super) data: Value,
}

impl SavedFact {
    fn new(fact: &impl Serialize) -> sqlx::Result<Self> {
        Self::deserialize(json(fact)?).map_err(|error| sqlx::Error::Encode(error.into()))
    }

    pub(super) fn read<S: Subject>(&self, version: i32) -> sqlx::Result<S::Fact> {
        if version != S::VERSION {
            return Err(sqlx::Error::Decode(
                format!("{} has the unknown version {version}", self.name).into(),
            ));
        }
        S::Fact::deserialize(json(self)?).map_err(|error| sqlx::Error::Decode(error.into()))
    }
}

impl Entry {
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn new<S: Subject>(
        product: &ProductName,
        subject: S,
        fact: &S::Fact,
    ) -> sqlx::Result<Self> {
        Self::with(Some(product.clone()), subject, fact)
    }

    /// For what belongs to no product, such as a person.
    ///
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn without_product<S: Subject>(subject: S, fact: &S::Fact) -> sqlx::Result<Self> {
        Self::with(None, subject, fact)
    }

    fn with<S: Subject>(
        product: Option<ProductName>,
        subject: S,
        fact: &S::Fact,
    ) -> sqlx::Result<Self> {
        Ok(Self {
            product,
            subject: subject.name(),
            version: S::VERSION,
            fact: SavedFact::new(fact)?,
        })
    }
}
