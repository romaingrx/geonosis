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
    characters::{is_blank, is_hidden_in_prose},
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
        MapRefusal, MergeYes, Words, asking, checks_refusals, from_runs, is_paused, map_refusals,
        merge_approvals, merge_refusal, merge_version, of_issue,
    },
};
pub use self::{
    questions::{InvalidQuestion, RunQuestion},
    service::{DecisionError, Decisions, RunQuestionError},
    store::{Earlier, earlier},
};
use crate::{
    history::{FromTo, Message, Subject},
    keys::Key as _,
};

const YES: &str = "yes";
const NO: &str = "no";

/// One of the options of a question, or own words.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Choice(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidChoice {
    #[error("an answer cannot be empty")]
    Blank,
    #[error("an answer has at most {} characters", Choice::MAX_CHARACTERS)]
    TooLong,
    #[error("an answer has no control characters or hidden text")]
    HiddenCharacter,
}

/// What a person says about the version that they read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NewAnswer {
    pub version: Version,
    pub choice: Choice,
    /// Only a yes to an approval needs none.
    pub reason: Option<Reason>,
}

impl Choice {
    /// A prompt would cut a longer one, and its author would not know.
    pub const MAX_CHARACTERS: usize = 10_000;

    /// # Errors
    ///
    /// Returns an error when the text is blank or too long, or a person cannot see all of it.
    pub fn parse(text: &str) -> Result<Self, InvalidChoice> {
        if is_blank(text) {
            Err(InvalidChoice::Blank)
        } else if text.chars().count() > Self::MAX_CHARACTERS {
            Err(InvalidChoice::TooLong)
        } else if text.contains(is_hidden_in_prose) {
            Err(InvalidChoice::HiddenCharacter)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn yes() -> Self {
        Self(YES.to_owned())
    }

    #[must_use]
    pub fn no() -> Self {
        Self(NO.to_owned())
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
