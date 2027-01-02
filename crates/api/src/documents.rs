use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::{goals::GoalText, times::Timestamp};

/// What a version holds, with one entry for each kind of document.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", content = "content", rename_all = "snake_case")]
pub enum Content {
    Goal(GoalText),
    /// What an issue is about.
    Description(Markdown),
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Markdown {
    #[schema(max_length = 50_000)]
    pub text: String,
}

/// From new to old.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Versions {
    pub items: Vec<VersionInfo>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct VersionInfo {
    #[schema(minimum = 1)]
    pub number: i32,
    /// The login of the person who saved it, or for whom an agent did.
    pub by: String,
    pub at: Timestamp,
}

/// It never changes.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Version {
    pub info: VersionInfo,
    pub content: Content,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewVersion {
    /// The number that the caller read. The save is refused when there is a newer one.
    #[schema(minimum = 1)]
    pub read: i32,
    pub content: Content,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SavedVersion {
    /// The one that the caller read, when the content is the same.
    #[schema(minimum = 1)]
    pub number: i32,
}
