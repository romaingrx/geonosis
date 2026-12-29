use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// One difference between two maps of a product. A person approves the whole list.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum MapDifference {
    PartAdded {
        part: String,
    },
    PartRemoved {
        part: String,
    },
    LinkAdded {
        from: String,
        to: String,
    },
    LinkRemoved {
        from: String,
        to: String,
    },
    /// What others can call or see of this part.
    InterfaceChanged {
        part: String,
    },
    LibraryAdded {
        part: String,
        library: String,
    },
    LibraryRemoved {
        part: String,
        library: String,
    },
    PromiseChanged {
        promise: String,
        /// None when the promise is gone.
        text: Option<String>,
    },
    /// A file that decides how the change is checked, such as a build setting or the
    /// instructions of an agent.
    SafeguardChanged {
        file: String,
    },
}

/// Names exactly what a person approves. The order of the list does not matter, so a
/// difference that was planned and the same one found in the code are equal.
///
/// # Errors
///
/// Returns an error when the list cannot be written as JSON.
pub fn version(differences: &[MapDifference]) -> serde_json::Result<Option<String>> {
    let differences: BTreeSet<_> = differences.iter().collect();
    if differences.is_empty() {
        return Ok(None);
    }
    serde_json::to_string(&differences).map(Some)
}
