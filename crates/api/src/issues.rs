use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::{changes::Covered, maps::MapDifference, products::ProductName, repos::RepoName};

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Issue {
    /// Identifies the issue. It never changes.
    #[schema(minimum = 1)]
    pub number: i32,
    pub product: ProductName,
    pub title: String,
    pub state: IssueState,
    /// The login of the person who answers its questions.
    pub owner: String,
    /// The number of its goal. None before it is planned, and for work that restores a
    /// promise.
    #[schema(minimum = 1)]
    #[schema(required)]
    pub goal: Option<i32>,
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
    pub product: ProductName,
    /// One line of text. Spaces around it are dropped.
    #[schema(min_length = 1, max_length = 200)]
    pub title: String,
    /// The number of its goal, which no plan can change. None leaves it to the plan.
    #[schema(minimum = 1)]
    pub goal: Option<i32>,
}

/// The details that a planner gave an issue.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssuePlan {
    /// The number of its goal. It stays the same when the issue has one already. None for
    /// work that restores a promise.
    #[schema(required)]
    pub goal: Option<i32>,
    pub covers: Vec<Covered>,
    /// In the order in which they land.
    pub repos: Vec<RepoName>,
    /// Empty when the shape of the product stays the same.
    pub map_change: Vec<MapDifference>,
    /// The numbers of the issues that have to be closed first.
    pub blocked_by: Vec<i32>,
}
