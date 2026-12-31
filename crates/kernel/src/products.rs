use alloc::{borrow::ToOwned as _, string::String};
use core::{
    fmt::{self, Display, Formatter},
    str::FromStr,
};

use thiserror::Error;

/// The permanent name of a product. It is also the name of its folder in git.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ProductName(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error(
    "a product name has 1 to {} small letters, digits or single hyphens, and starts and ends without a hyphen",
    ProductName::MAX_CHARACTERS
)]
pub struct InvalidProductName;

impl ProductName {
    pub const MAX_CHARACTERS: usize = 60;

    /// # Errors
    ///
    /// Returns an error when the text cannot be the name of a folder.
    pub fn parse(text: &str) -> Result<Self, InvalidProductName> {
        let word = |part: &str| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        };
        if text.len() <= Self::MAX_CHARACTERS && text.split('-').all(word) {
            Ok(Self(text.to_owned()))
        } else {
            Err(InvalidProductName)
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl FromStr for ProductName {
    type Err = InvalidProductName;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        Self::parse(text)
    }
}

impl Display for ProductName {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
