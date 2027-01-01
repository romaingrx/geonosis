use std::{error::Error, iter};

/// The error with everything that caused it, one on each line.
#[must_use]
pub fn reason(error: &dyn Error) -> String {
    iter::successors(Some(error), |&error| error.source())
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join("\n  because: ")
}
