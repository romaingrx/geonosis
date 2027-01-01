use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::repos::RepoName;

/// The full hash of a git commit.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(transparent)]
#[schema(pattern = "^([0-9a-f]{40}|[0-9a-f]{64})$")]
pub struct CommitHash(pub String);

/// One commit in one repo.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RepoCommit {
    pub repo: RepoName,
    pub commit: CommitHash,
}

/// A part of a build, which lands as its own pull request.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BuiltPart {
    pub repo: RepoName,
    /// It contains the part before it in the same repo.
    pub commit: CommitHash,
    /// The title of the issue when there is none.
    pub title: Option<String>,
}

/// What one part of a change does in its repo, from `base` to `head`.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PartDifference {
    pub repo: RepoName,
    pub base: CommitHash,
    pub head: CommitHash,
    /// The title of the issue when there is none.
    #[schema(required)]
    pub title: Option<String>,
}
