use thiserror::Error;

use crate::ids::{AppId, PersonId, RunId};

/// Who is asking, as proven by the token of the request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Caller {
    /// A person who signed in on the web page.
    Web(PersonId),
    /// A sign-in that `geo` made on a person's own machine. An agent there can use it too.
    Geo(PersonId),
    Run(RunId),
}

/// Everybody who can do something here. Agents are apps.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Actor {
    Person(PersonId),
    App(AppId),
}

/// Who did something, for the history. Never a name, because names change.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum By {
    /// Nobody stands behind this actor.
    Own(Actor),
    /// An app that a person let act for them.
    For { app: AppId, person: PersonId },
    /// The app of this run, for its person. Both are saved with the run.
    Run(RunId),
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

impl AppId {
    /// Geonosis itself.
    pub const CORE: Self = Self::new(1);
    /// The agents that core starts.
    pub const FACTORY: Self = Self::new(2);
    /// The program on a person's own machine, with whatever agent uses it.
    pub const GEO: Self = Self::new(3);
}

impl By {
    pub const CORE: Self = Self::Own(Actor::App(AppId::CORE));
}

impl From<Caller> for By {
    fn from(caller: Caller) -> Self {
        match caller {
            Caller::Web(person) => Self::Own(Actor::Person(person)),
            Caller::Geo(person) => Self::For {
                app: AppId::GEO,
                person,
            },
            Caller::Run(run) => Self::Run(run),
        }
    }
}
