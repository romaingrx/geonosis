use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

use crate::{
    changes::Covered, goals::GoalText, maps::MapDifference, products::ProductName, repos::RepoName,
};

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
    /// The number of its goal. None for work that restores a promise.
    #[schema(minimum = 1)]
    #[schema(required)]
    pub goal: Option<i32>,
}

/// Which issues a list has. Without a field, it has those of every value.
#[derive(Clone, Copy, Debug, Default, Deserialize, IntoParams, PartialEq, Eq, Serialize)]
#[into_params(parameter_in = Query)]
pub struct IssueFilter {
    /// The number of their goal.
    #[param(minimum = 1)]
    pub goal: Option<i32>,
}

/// Which version of the setup of its product the agents of an issue come from.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssueSetup {
    #[schema(minimum = 1)]
    pub version: i32,
    /// The newest one, when it has other agents and the reader may move the issue to it.
    #[schema(required, minimum = 1)]
    pub newer: Option<i32>,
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
    /// The number of its goal, which stays the same. None for work that restores a promise.
    #[schema(minimum = 1)]
    pub goal: Option<i32>,
}

/// The first issue of a goal that is not saved yet. Its title comes from the outcome.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewIssueWithGoal {
    pub product: ProductName,
    pub goal: GoalText,
}

/// The details that a planner gave an issue.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssuePlan {
    pub covers: Vec<Covered>,
    pub repos: Vec<RepoName>,
    /// Empty when the shape of the product stays the same.
    pub map_change: Vec<MapDifference>,
    /// The numbers of the issues that have to be closed first.
    pub blocked_by: Vec<i32>,
}
