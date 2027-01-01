use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::products::ProductName;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Goal {
    /// Identifies the goal. It never changes.
    #[schema(minimum = 1)]
    pub number: i32,
    pub product: ProductName,
    /// The login of the person who approves it.
    pub owner: String,
    /// Counts the edits, also the small ones. What a person approves is [`version`].
    #[schema(minimum = 1)]
    pub edit: i32,
    /// An answer to this goal counts only for the same version.
    pub version: String,
    pub text: GoalText,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewGoal {
    pub product: ProductName,
    pub text: GoalText,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct GoalEdit {
    /// The edit that the caller read. An older one is refused.
    #[schema(minimum = 1)]
    pub edit: i32,
    /// An answer to this goal counts only for the same version.
    pub version: String,
    pub text: GoalText,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct GoalText {
    #[schema(min_length = 1)]
    pub outcome: String,
    #[schema(min_length = 1)]
    pub why: String,
    pub horizon: Horizon,
    /// What others can call or see. The hidden checks are written from it alone.
    pub interface: String,
    #[schema(min_items = 1)]
    pub criteria: Vec<Criterion>,
}

/// The place on the roadmap.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Horizon {
    Now,
    Next,
    Later,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Criterion {
    /// Permanent.
    #[schema(min_length = 1)]
    pub id: String,
    /// Rises only when the meaning changes. Then its proof does not count any more.
    /// A new criterion, or a new meaning, takes the edit that the caller read plus one, and
    /// 1 in a new goal. So a revision never comes back.
    #[schema(minimum = 1)]
    pub revision: u32,
    #[schema(min_length = 1)]
    pub text: String,
    /// How to see that it is true.
    #[schema(min_length = 1)]
    pub check: String,
}

/// Names exactly what a person approves: the outcome, the interface, and the meaning of
/// each criterion. Another reason or place on the roadmap needs no new yes.
///
/// # Errors
///
/// Returns an error when the goal cannot be written as JSON.
pub fn version(goal: &GoalText) -> serde_json::Result<String> {
    let criteria: BTreeSet<_> = goal
        .criteria
        .iter()
        .map(|criterion| (&criterion.id, criterion.revision))
        .collect();
    serde_json::to_string(&(&goal.outcome, &goal.interface, criteria))
}
