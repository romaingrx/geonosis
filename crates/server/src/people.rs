mod service;
mod store;

use thiserror::Error;

pub use self::service::{EnrollError, enroll, make_admin};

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
