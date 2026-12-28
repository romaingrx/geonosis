use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    decisions::Decision,
    issues::Issue,
    maps::MapDifference,
    repos::RepoName,
    runs::{Job, Run},
};

/// Everything about one issue that a person needs to decide on it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssueDetails {
    pub issue: Issue,
    pub covers: Vec<Covered>,
    /// Empty when the shape of the product stays the same.
    pub map: Vec<MapDifference>,
    /// What keeps the issue in its state. Empty when it can move on.
    pub gaps: Vec<Gap>,
    /// From old to new.
    pub decisions: Vec<Decision>,
    /// From old to new.
    pub runs: Vec<Run>,
}

/// What a person says yes or no to before an issue moves on.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Approval {
    Goal,
    MapChange,
    Merge,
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

/// One thing that keeps a gate closed.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Gap {
    /// Other issues have to be closed first.
    Blocked {
        issues: Vec<i32>,
    },
    /// The plan names no criterion or no repo.
    NothingPlanned,
    Unapproved {
        approval: Approval,
        version: String,
        /// The logins of the people whose yes is missing.
        people: Vec<String>,
    },
    /// What the issue covers changed after its checks were written.
    Outdated,
    Missing {
        job: Job,
    },
    Open {
        run: Uuid,
    },
    Failed {
        run: Uuid,
    },
    /// The same step broke again and again.
    Stuck {
        run: Uuid,
    },
    /// The build does not make the map change that was planned.
    MapUnchanged {
        run: Uuid,
    },
    /// The code host did not tell where main is.
    UnknownMain {
        repo: RepoName,
    },
    /// Another issue is landing in this repo.
    Busy {
        repo: RepoName,
    },
    /// It went back too often to try again without a person.
    TooManyAttempts,
}
