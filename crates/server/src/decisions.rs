//! What people are asked, and what they answered.

mod answers;
mod details;
mod needed;
mod open;
mod questions;
mod routes;
mod service;
mod store;

use std::fmt;

use api::decisions::Topic;
use kernel::{
    approvals::Version,
    ids::{DecisionId, PersonId},
    reasons::Reason,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub(crate) use self::{
    details::details,
    needed::Needed,
    open::open,
    routes::{Contract, routes},
    service::{answers, ask, ask_from_run, reassign},
    store::{
        MapRefusal, MergeYes, Words, asking, checks_refusals, is_paused, map_refusals,
        merge_approvals, merge_refusal, merge_version, of_issue,
    },
};
pub use self::{
    questions::{EmptyQuestion, RunQuestion},
    service::{DecisionError, Decisions},
    store::{Earlier, earlier},
};
use crate::{
    history::{FromTo, Message, Subject},
    keys::Key as _,
};

/// One of the options of a question, or own words for the question of a run.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(try_from = "String")]
pub struct Choice(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("an answer cannot be empty")]
pub struct EmptyChoice;

/// What a person says about the version that they read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewAnswer {
    pub version: Version,
    pub choice: Choice,
    /// Only a yes to an approval needs none.
    pub reason: Option<Reason>,
}

impl Choice {
    /// # Errors
    ///
    /// Returns an error when the text is blank.
    pub fn parse(text: &str) -> Result<Self, EmptyChoice> {
        text.to_owned().try_into()
    }

    #[must_use]
    pub fn yes() -> Self {
        Self("yes".to_owned())
    }

    #[must_use]
    pub fn no() -> Self {
        Self("no".to_owned())
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for Choice {
    type Error = EmptyChoice;

    fn try_from(text: String) -> Result<Self, EmptyChoice> {
        if text.trim().is_empty() {
            Err(EmptyChoice)
        } else {
            Ok(Self(text))
        }
    }
}

impl fmt::Display for Choice {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum DecisionFact {
    #[serde(rename = "decision.asked")]
    Asked { subject: Topic, person: Uuid },
    /// The question now waits for somebody else.
    #[serde(rename = "decision.reassigned")]
    Reassigned { asked: FromTo<Uuid> },
    #[serde(rename = "decision.answered")]
    Answered { subject: Topic },
}

impl DecisionFact {
    fn reassigned(from: PersonId, to: PersonId) -> Self {
        Self::Reassigned {
            asked: FromTo::ids(from, to),
        }
    }

    pub(crate) fn people(&self) -> Vec<Uuid> {
        match self {
            Self::Asked { person, .. } => vec![*person],
            Self::Reassigned { asked } => vec![asked.from, asked.to],
            Self::Answered { .. } => Vec::new(),
        }
    }
}

impl Subject for DecisionId {
    type Fact = DecisionFact;

    const KIND: &'static str = "decision";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    fn told(fact: &DecisionFact) -> Option<Message> {
        match fact {
            DecisionFact::Asked { .. }
            | DecisionFact::Reassigned { .. }
            | DecisionFact::Answered { .. } => None,
        }
    }
}
