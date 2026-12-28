//! What people are asked, and what they answered.

mod questions;
mod service;
mod store;

use std::fmt;

use kernel::{approvals::Version, reasons::Reason};
use serde::{Deserialize, Serialize};

pub use self::service::{DecisionError, Decisions};
use self::store::SubjectColumn;
pub(crate) use self::{
    service::ask,
    store::{answers, is_paused},
};
use crate::history::Fact;

/// One of the options of a question.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(transparent)]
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

#[derive(Serialize)]
struct Answered {
    subject: SubjectColumn,
}

impl Fact for Answered {
    const NAME: &'static str = "decision.answered";
    const VERSION: i32 = 1;
}
