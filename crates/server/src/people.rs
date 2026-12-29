mod service;
mod store;

use serde::Serialize;
use thiserror::Error;

pub use self::service::{EnrollError, enroll, make_admin};
use crate::history::{Fact, FromTo};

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

#[derive(Serialize)]
struct Added;

impl Fact for Added {
    const NAME: &'static str = "person.added";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Promoted {
    is_admin: FromTo<bool>,
}

impl Promoted {
    const fn new() -> Self {
        Self {
            is_admin: FromTo {
                from: false,
                to: true,
            },
        }
    }
}

impl Fact for Promoted {
    const NAME: &'static str = "person.promoted";
    const VERSION: i32 = 1;
}
