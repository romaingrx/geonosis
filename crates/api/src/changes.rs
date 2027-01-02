use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    comments::Comment, commits::RepoCommit, decisions::Decision, goals::Goal, issues::IssueSetup,
    maps::MapDifference, runs::Run,
};

/// Everything about the change of one issue that a person needs to decide on it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChangeDetails {
    /// None until an agent worked on it.
    #[schema(required)]
    pub setup: Option<IssueSetup>,
    pub description: Description,
    /// None for work that restores a promise.
    #[schema(required)]
    pub goal: Option<Goal>,
    pub proof_kind: ProofKind,
    /// What the issue has to make true.
    pub covers: Vec<Cover>,
    /// Empty when the shape of the product should stay the same.
    pub planned_map: Vec<MapDifference>,
    /// None until the hidden checks passed on the newest commits, or only their map was compared.
    #[schema(required)]
    pub proof: Option<ChangeProof>,
    /// Also those about its goal and its runs, from old to new.
    pub decisions: Vec<Decision>,
    /// From old to new.
    pub runs: Vec<Run>,
    /// From old to new, also those that are resolved.
    pub comments: Vec<Comment>,
}

/// What the issue is about. The routes of documents read and save its versions.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Description {
    /// Its id as a document.
    pub document: Uuid,
    /// The newest version.
    #[schema(minimum = 1)]
    pub number: i32,
    pub text: String,
}

/// A criterion or a promise, in the words that it has now.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Cover {
    /// In the meaning that it has now.
    pub covered: Covered,
    pub text: String,
    /// How to see that it is true. None for a promise, which names its test on the map.
    #[schema(required)]
    pub check: Option<String>,
    /// Whether the newest commits passed the hidden checks for this meaning. Nothing else counts.
    pub is_proven: bool,
}

/// What shows that the change of an issue is right.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ProofKind {
    HiddenChecks,
    /// A review, and the checks that main of the repo requires before it lands.
    RepoChecks,
}

/// What passed the hidden checks, or what the comparison of the map saw.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChangeProof {
    pub code: Vec<RepoCommit>,
    /// What the code really changes on the map.
    pub map: Vec<MapDifference>,
}

/// One thing that an issue makes true.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Covered {
    /// A criterion of its goal, in the meaning that it had in this revision.
    Criterion { id: String, revision: u32 },
    /// A promise of the map that the issue restores.
    Promise { id: String, text: String },
}
