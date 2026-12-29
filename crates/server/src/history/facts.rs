use std::fmt;

use kernel::{
    ids::{DecisionId, PersonId, RunId},
    products::ProductName,
};
use serde::Serialize;
use serde_json::Value;

use crate::{
    columns::json,
    keys::Key as _,
    numbers::{GoalNumber, IssueNumber},
};

/// Something that happened, in the shape that the history keeps. It holds ids, kinds and
/// numbers. Text that somebody wrote stays in its own table, and the fact names its version.
///
/// Saved facts are never rewritten. When a shape changes, raise its version.
pub trait Fact: Serialize {
    const NAME: &'static str;
    const VERSION: i32;
}

/// A value before and after a change.
#[derive(Debug, Serialize)]
pub(crate) struct FromTo<T> {
    pub(crate) from: T,
    pub(crate) to: T,
}

/// The object that a fact is about. The history keeps it as text, such as `issue/12`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Subject {
    Goal(GoalNumber),
    Issue(IssueNumber),
    Run(RunId),
    Decision(DecisionId),
    Person(PersonId),
}

/// A fact and what it is about. The [`Change`](super::Change) knows who caused it.
#[derive(Clone, Debug)]
pub struct Entry {
    pub(super) product: Option<ProductName>,
    pub(super) subject: Subject,
    pub(super) name: &'static str,
    pub(super) version: i32,
    pub(super) data: Value,
}

impl fmt::Display for Subject {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Goal(number) => write!(f, "goal/{number}"),
            Self::Issue(number) => write!(f, "issue/{number}"),
            Self::Run(run) => write!(f, "run/{}", run.uuid()),
            Self::Decision(decision) => write!(f, "decision/{}", decision.uuid()),
            Self::Person(person) => write!(f, "person/{}", person.uuid()),
        }
    }
}

impl Entry {
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn new<F: Fact>(product: &ProductName, subject: Subject, fact: &F) -> sqlx::Result<Self> {
        Self::with(Some(product.clone()), subject, fact)
    }

    /// For what belongs to no product, such as a person.
    ///
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn without_product<F: Fact>(subject: Subject, fact: &F) -> sqlx::Result<Self> {
        Self::with(None, subject, fact)
    }

    fn with<F: Fact>(
        product: Option<ProductName>,
        subject: Subject,
        fact: &F,
    ) -> sqlx::Result<Self> {
        Ok(Self {
            product,
            subject,
            name: F::NAME,
            version: F::VERSION,
            data: json(fact)?,
        })
    }
}
