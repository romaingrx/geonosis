use alloc::string::String;

use thiserror::Error;

use crate::ids::{PersonId, RunId};

/// Who is asking, as proven by the token of the request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Caller {
    /// A person who signed in on the web page.
    Web(PersonId),
    /// A sign-in that `geo` made on a person's own machine. An agent there can use it too.
    Geo(PersonId),
    Run(RunId),
}

/// Who did something, for the history. Never a name, because names change.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Actor {
    Person(PersonId),
    /// `geo` on this person's own machine.
    Geo(PersonId),
    Run(RunId),
    Core,
    /// Another system, which has no rights here.
    Outside {
        source: String,
        /// Who did it there. A clock has no accounts.
        account: Option<String>,
    },
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("only a person who signed in on the web page can answer a decision")]
pub struct CannotAnswer;

impl Caller {
    /// The person whose answer this is.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have sent the answer.
    pub const fn answers(self) -> Result<PersonId, CannotAnswer> {
        match self {
            Self::Web(person) => Ok(person),
            Self::Geo(_) | Self::Run(_) => Err(CannotAnswer),
        }
    }

    /// The person behind the request, who can own things. None for a run. It does not show
    /// that the person decided it, see [`Self::answers`].
    #[must_use]
    pub const fn person(self) -> Option<PersonId> {
        match self {
            Self::Web(person) | Self::Geo(person) => Some(person),
            Self::Run(_) => None,
        }
    }

    /// The person on whose own machine this happens. None on the web page and in a run.
    #[must_use]
    pub const fn local(self) -> Option<PersonId> {
        match self {
            Self::Geo(person) => Some(person),
            Self::Web(_) | Self::Run(_) => None,
        }
    }
}

impl From<Caller> for Actor {
    fn from(caller: Caller) -> Self {
        match caller {
            Caller::Web(person) => Self::Person(person),
            Caller::Geo(person) => Self::Geo(person),
            Caller::Run(run) => Self::Run(run),
        }
    }
}
