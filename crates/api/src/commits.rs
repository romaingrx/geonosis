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

/// What one repo changes, from `base` to `head`.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RepoDifference {
    pub repo: RepoName,
    pub base: CommitHash,
    pub head: CommitHash,
}
