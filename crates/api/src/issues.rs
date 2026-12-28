use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Issue {
    /// Identifies the issue. It never changes.
    #[schema(minimum = 1)]
    pub number: i32,
    pub title: String,
    pub state: IssueState,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum IssueState {
    Plan,
    Build,
    Prove,
    Ship,
    Closed,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewIssue {
    /// One line of text. Spaces around it are dropped.
    #[schema(min_length = 1, max_length = 200)]
    pub title: String,
}
