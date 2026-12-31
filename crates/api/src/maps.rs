use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use time::{OffsetDateTime, serde::rfc3339};
use utoipa::ToSchema;

use crate::{commits::CommitHash, products::ProductName};

/// The exit code of `geonosis map diff` when the later map is not true.
pub const UNTRUE_MAP: u8 = 3;

/// The newest map that was saved for a product.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ProductMap {
    pub product: ProductName,
    /// The commit that it was read from.
    pub commit: CommitHash,
    #[serde(with = "rfc3339")]
    pub saved_at: OffsetDateTime,
    pub shape: MapShape,
}

/// Says that a product has a map, without its shape.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MapSummary {
    pub product: ProductName,
    #[serde(with = "rfc3339")]
    pub saved_at: OffsetDateTime,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MapShape {
    pub parts: Vec<MapPart>,
    /// What runs outside the code of the product.
    pub systems: Vec<MapSystem>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MapPart {
    pub id: String,
    pub purpose: String,
    /// A login on the code host.
    pub owner: String,
    /// Links to a part that the code shows.
    pub uses: Vec<String>,
    /// Links to a part or a system that a person declared, because no code shows them.
    pub calls: Vec<String>,
    pub promises: Vec<MapPromise>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MapSystem {
    pub id: String,
    pub purpose: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MapPromise {
    pub id: String,
    pub text: String,
    /// The test that guards it. Without one, the promise is unguarded.
    #[schema(required)]
    pub check: Option<String>,
}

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
