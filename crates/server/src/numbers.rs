//! The numbers by which people name things.

use std::{fmt, num::ParseIntError, str::FromStr};

use serde::Deserialize;

macro_rules! numbers {
    ($($(#[$doc:meta])* $name:ident),+ $(,)?) => {
        $(
            $(#[$doc])*
            #[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, sqlx::Type)]
            #[serde(transparent)]
            #[sqlx(transparent)]
            pub struct $name(i32);

            impl $name {
                #[must_use]
                pub const fn new(number: i32) -> Self {
                    Self(number)
                }

                #[must_use]
                pub const fn get(self) -> i32 {
                    self.0
                }
            }

            impl fmt::Display for $name {
                fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                    write!(f, "{}", self.0)
                }
            }

            impl FromStr for $name {
                type Err = ParseIntError;

                fn from_str(text: &str) -> Result<Self, ParseIntError> {
                    text.parse().map(Self)
                }
            }
        )+
    };
}

numbers!(GoalNumber, IssueNumber);
