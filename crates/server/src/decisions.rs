//! What people are asked, and what they answered.

mod answers;
mod questions;
mod service;
mod store;

use std::fmt;

use kernel::{
    approvals::Version,
    ids::{DecisionId, PersonId},
    products::ProductName,
    reasons::Reason,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub use self::service::{DecisionError, Decisions};
use self::{questions::NewQuestion, store::SubjectColumn};
pub(crate) use self::{
    service::{answers, ask, reassign},
    store::is_paused,
};
use crate::{
    history::{Entry, Fact, FromTo, Subject},
    keys::Key as _,
};

/// One of the options of a question.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, sqlx::Type)]
#[serde(transparent)]
#[sqlx(transparent)]
pub struct Choice(String);

/// What a person says about the version that they read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewAnswer {
    pub version: Version,
    pub choice: Choice,
    pub reason: Reason,
}

impl Choice {
    #[must_use]
    pub fn new(text: &str) -> Self {
        Self(text.to_owned())
    }

    #[must_use]
    pub fn yes() -> Self {
        Self::new("yes")
    }

    #[must_use]
    pub fn no() -> Self {
        Self::new("no")
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl Asked {
    fn entry(new: &NewQuestion<'_>, decision: DecisionId) -> sqlx::Result<Entry> {
        let asked = Self {
            subject: new.about.subject(),
        };
        Entry::new(new.product, Subject::Decision(decision), &asked)
    }
}

impl Answered {
    fn entry(
        product: &ProductName,
        subject: SubjectColumn,
        decision: DecisionId,
    ) -> sqlx::Result<Entry> {
        Entry::new(product, Subject::Decision(decision), &Self { subject })
    }
}

impl fmt::Display for Choice {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[derive(Serialize)]
struct Asked {
    subject: SubjectColumn,
}

impl Fact for Asked {
    const NAME: &'static str = "decision.asked";
    const VERSION: i32 = 1;
}

/// The question now waits for somebody else.
#[derive(Serialize)]
struct Reassigned {
    asked: FromTo<Uuid>,
}

impl Reassigned {
    fn new(from: PersonId, to: PersonId) -> Self {
        Self {
            asked: FromTo {
                from: from.uuid(),
                to: to.uuid(),
            },
        }
    }
}

impl Fact for Reassigned {
    const NAME: &'static str = "decision.reassigned";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Answered {
    subject: SubjectColumn,
}

impl Fact for Answered {
    const NAME: &'static str = "decision.answered";
    const VERSION: i32 = 1;
}
