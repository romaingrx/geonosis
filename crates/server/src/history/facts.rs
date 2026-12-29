use std::fmt;

use kernel::{
    ids::{DecisionId, RunId},
    products::ProductName,
};
use serde::Serialize;
use serde_json::Value;

use crate::{
    columns::json,
    keys::Key as _,
    numbers::{GoalNumber, IssueNumber},
};

/// Something that happened, in the shape that the history keeps. It holds ids and
/// kinds, never text that came from outside.
///
/// Saved facts are never rewritten. When a shape changes, raise its version.
pub trait Fact: Serialize {
    const NAME: &'static str;
    const VERSION: i32;
}

/// The value of a field before and after a change.
#[derive(Serialize)]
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
}

/// A fact and what it is about. The [`Change`](super::Change) knows who caused it.
#[derive(Clone, Debug)]
pub struct Entry {
    pub(super) product: ProductName,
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
        }
    }
}

impl Entry {
    /// # Errors
    ///
    /// Returns an error when the fact cannot be written as JSON.
    pub fn new<F: Fact>(product: &ProductName, subject: Subject, fact: &F) -> sqlx::Result<Self> {
        Ok(Self {
            product: product.clone(),
            subject,
            name: F::NAME,
            version: F::VERSION,
            data: json(fact)?,
        })
    }
}
