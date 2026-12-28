//! What people want, and what they approve of it.

mod service;
mod store;

use api::goals::{self as wire, GoalText};
use kernel::{
    approvals::Version,
    ids::{GoalId, PersonId},
};

pub use self::service::{GoalError, create, edit};
pub(crate) use self::store::{find, find_by_number};

/// A saved goal.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Goal {
    pub id: GoalId,
    /// Identifies the goal for people.
    pub number: i32,
    pub product: String,
    /// Who approves it.
    pub owner: PersonId,
    /// Rises with each edit.
    pub edit: i32,
    pub text: GoalText,
}

impl Goal {
    /// Names exactly what its owner approves.
    pub(crate) fn version(&self) -> sqlx::Result<Version> {
        wire::version(&self.text)
            .map(Version::new)
            .map_err(|error| sqlx::Error::Encode(error.into()))
    }

    /// The revision that a criterion has now. None when the goal does not have it any more.
    pub(crate) fn revision(&self, criterion: &str) -> Option<u32> {
        let mut criteria = self.text.criteria.iter();
        criteria
            .find(|other| other.id == criterion)
            .map(|found| found.revision)
    }
}
