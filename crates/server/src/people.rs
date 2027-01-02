mod service;
mod store;

use kernel::ids::PersonId;
use serde::{Deserialize, Serialize};
use thiserror::Error;

pub use self::service::{EnrollError, enroll, enroll_account, find, make_only_admin};
pub(crate) use self::store::{account, login, names, of_account};
use crate::{
    history::{FromTo, Message, Subject},
    keys::Key as _,
};

/// The name of a person on the code host.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Login(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a login cannot be empty")]
pub struct InvalidLogin;

impl Login {
    /// # Errors
    ///
    /// Returns an error when the text is empty.
    pub fn parse(text: &str) -> Result<Self, InvalidLogin> {
        if text.is_empty() {
            Err(InvalidLogin)
        } else {
            Ok(Self(text.to_owned()))
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum System {
    Github,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Account {
    pub system: System,
    /// The id that never changes there, unlike a login.
    pub id: String,
}

impl Account {
    #[must_use]
    pub fn on_github(id: u64) -> Self {
        Self {
            system: System::Github,
            id: id.to_string(),
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum PersonFact {
    #[serde(rename = "person.added")]
    Added,
    #[serde(rename = "person.linked")]
    Linked { system: System },
    #[serde(rename = "person.renamed")]
    Renamed,
    #[serde(rename = "person.promoted")]
    Promoted { is_admin: FromTo<bool> },
    #[serde(rename = "person.demoted")]
    Demoted { is_admin: FromTo<bool> },
}

impl PersonFact {
    const PROMOTED: Self = Self::Promoted {
        is_admin: FromTo {
            from: false,
            to: true,
        },
    };
    const DEMOTED: Self = Self::Demoted {
        is_admin: FromTo {
            from: true,
            to: false,
        },
    };
}

impl Subject for PersonId {
    type Fact = PersonFact;

    const KIND: &'static str = "person";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    fn told(fact: &PersonFact) -> Option<Message> {
        match fact {
            PersonFact::Added
            | PersonFact::Linked { .. }
            | PersonFact::Renamed
            | PersonFact::Promoted { .. }
            | PersonFact::Demoted { .. } => None,
        }
    }
}
