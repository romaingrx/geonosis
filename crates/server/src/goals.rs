//! What people want, and what they approve of it.

mod details;
mod revisions;
mod routes;
mod service;
mod store;
mod words;

use api::goals::{self as wire, Criterion, GoalText};
use kernel::{
    approvals::Version,
    ids::{DocumentId, GoalId, PersonId},
    products::ProductName,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    documents::VersionNumber,
    history::{Entry, FromTo, Message, Subject},
    keys::Key as _,
    numbers::GoalNumber,
    people::Login,
};

pub(crate) use self::{
    details::details,
    routes::{Contract, routes},
    service::create,
    store::{find, find_by_number, interface_at, read},
};
pub use self::{
    revisions::InvalidRevision,
    service::{GoalError, Goals},
    words::{InvalidWords, Words},
};

/// A saved goal.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Goal {
    pub id: GoalId,
    pub number: GoalNumber,
    pub product: ProductName,
    /// Who approves it.
    pub owner: PersonId,
    pub owner_login: Login,
    /// Rises with each edit.
    pub edit: VersionNumber,
    pub text: GoalText,
}

/// A goal in a list, and how far it is.
pub(crate) struct Summary {
    number: GoalNumber,
    product: ProductName,
    owner: Login,
    text: GoalText,
    /// With the closed ones.
    issues: i32,
    closed: i32,
}

impl Goal {
    fn created(&self) -> sqlx::Result<Entry> {
        let created = GoalFact::Created { id: self.id.uuid() };
        Entry::new(&self.product, self.number, &created)
    }

    /// Names exactly what its owner approves.
    pub(crate) fn version(&self) -> sqlx::Result<Version> {
        version(&self.text)
    }

    /// The words that a criterion has now. None when the goal does not have it any more.
    pub(crate) fn criterion(&self, id: &str) -> Option<&Criterion> {
        self.text.criteria.iter().find(|one| one.id == id)
    }
}

fn version(text: &GoalText) -> sqlx::Result<Version> {
    wire::version(text)
        .map(Version::new)
        .map_err(|error| sqlx::Error::Encode(error.into()))
}

/// A goal and its document have one id.
pub(crate) const fn document(goal: GoalId) -> DocumentId {
    DocumentId::new(goal.get())
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum GoalFact {
    #[serde(rename = "goal.created")]
    Created { id: Uuid },
    /// Older than the documents, which write `document.saved`.
    #[serde(rename = "goal.edited")]
    Edited { edit: FromTo<i32> },
}

impl Subject for GoalNumber {
    type Fact = GoalFact;

    const KIND: &'static str = "goal";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.to_string()
    }

    fn told(fact: &GoalFact) -> Option<Message> {
        match fact {
            GoalFact::Created { .. } | GoalFact::Edited { .. } => None,
        }
    }
}
