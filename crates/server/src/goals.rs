//! What people want, and what they approve of it.

mod revisions;
mod routes;
mod service;
mod store;
mod words;

use api::goals::{self as wire, Criterion, GoalText};
use kernel::{
    approvals::Version,
    ids::{GoalId, PersonId},
    products::ProductName,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    history::{Entry, FromTo, Message, Subject},
    keys::Key as _,
    numbers::GoalNumber,
    people::Login,
};

pub use self::{
    revisions::{EditNumber, InvalidRevision},
    service::{GoalError, Goals},
    words::{InvalidWords, Words},
};
pub(crate) use self::{
    routes::{Contract, routes},
    store::{find, find_by_number, read},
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
    pub edit: EditNumber,
    pub text: GoalText,
}

impl Goal {
    fn created(&self) -> sqlx::Result<Entry> {
        let created = GoalFact::Created { id: self.id.uuid() };
        Entry::new(&self.product, self.number, &created)
    }

    fn edited(&self, from: EditNumber) -> sqlx::Result<Entry> {
        let edited = GoalFact::Edited {
            edit: FromTo {
                from: from.get(),
                to: self.edit.get(),
            },
        };
        Entry::new(&self.product, self.number, &edited)
    }

    /// Names exactly what its owner approves.
    pub(crate) fn version(&self) -> sqlx::Result<Version> {
        wire::version(&self.text)
            .map(Version::new)
            .map_err(|error| sqlx::Error::Encode(error.into()))
    }

    /// The words that a criterion has now. None when the goal does not have it any more.
    pub(crate) fn criterion(&self, id: &str) -> Option<&Criterion> {
        self.text.criteria.iter().find(|one| one.id == id)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum GoalFact {
    #[serde(rename = "goal.created")]
    Created { id: Uuid },
    /// Both can be read in `goal_edit`.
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
