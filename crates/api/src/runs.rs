//! How `geo` works on a run.
//!
//! It reads the file of a token again each time: a token lasts only minutes, and Kubernetes
//! writes the next one into the same file. Core is also the git remote of a pod, and only
//! core pushes to the code host.

use serde::{Deserialize, Serialize};
use time::{OffsetDateTime, serde::rfc3339};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    changes::Covered,
    commits::{CommitHash, RepoCommit},
    maps::MapDifference,
    products::ProductName,
    repos::RepoName,
};

pub const ADDRESS: &str = "GEONOSIS_ADDRESS";
pub const TOKEN_FILE: &str = "GEONOSIS_TOKEN_FILE";
pub const GATEWAY: &str = "GEONOSIS_GATEWAY";
pub const GATEWAY_TOKEN_FILE: &str = "GEONOSIS_GATEWAY_TOKEN_FILE";

/// The branch of a run, the only one that its pod can push to.
#[must_use]
pub fn branch(run: Uuid) -> String {
    format!("runs/{run}")
}

/// Starts each reason that core gives git, when the same call would be refused again.
pub const REFUSED: &str = "core refuses: ";

/// One attempt at one step, done by a pod, a person's own machine or core.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Run {
    pub id: Uuid,
    pub product: ProductName,
    /// None for a check of the running product that no issue asked for.
    #[schema(required)]
    pub issue: Option<RunIssue>,
    pub job: Job,
    pub place: Place,
    pub status: RunStatus,
    /// None for a step without an agent.
    #[schema(required)]
    pub agent: Option<Agent>,
    /// Differs from the model of the agent when the provider answered with another one.
    #[schema(required)]
    pub model_answered: Option<String>,
    /// In millionths of a US dollar.
    #[schema(required)]
    pub cost_micro_usd: Option<i64>,
    /// None when it said nothing.
    #[schema(required)]
    pub summary: Option<RunSummary>,
    #[serde(with = "rfc3339")]
    pub created_at: OffsetDateTime,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RunIssue {
    #[schema(minimum = 1)]
    pub number: i32,
    /// Rises each time the issue goes back.
    #[schema(minimum = 1)]
    pub attempt: i32,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Job {
    Plan,
    WriteChecks,
    TryChecks,
    Build,
    Check,
    Review,
    Combine,
    Land,
    LiveCheck,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Place {
    Pod,
    /// The machine of the person who claimed the issue.
    Local {
        login: String,
    },
    Core,
}

/// What a run did and why it failed.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum RunSummary {
    Shown {
        text: String,
    },
    /// Until the issue is closed, because it could tell something about the hidden checks.
    Hidden,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum RunStatus {
    Asked,
    Started,
    Passed,
    Failed,
    WrongCheck,
    /// It says nothing about the change.
    Broken,
    Stopped,
}

/// How a run ended.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Passed,
    Failed,
    /// The change is not at fault, the hidden checks are.
    WrongCheck,
    /// It says nothing about the change. See [`Cause`].
    Broken,
    Stopped,
}

/// Why a run broke.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Cause {
    /// Its pod is gone.
    Lost,
    TimedOut,
    /// The model or the code host refused to do it.
    Refused,
    /// It handed in something that core cannot use.
    Unusable,
    /// The work could not be finished.
    BrokeOff,
}

/// What does the work. Every name comes from a profile, so a new provider, model or
/// harness changes no code here.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Agent {
    pub role: Role,
    pub harness: String,
    pub provider: String,
    pub model: String,
    #[schema(required)]
    pub effort: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Planner,
    /// Writes the hidden checks. No other role can read them.
    Checker,
    Builder,
    Reviewer,
}

/// What `geo` gets when it asks for the work of its run.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Assignment {
    pub run: Uuid,
    pub job: Job,
    /// The code to start from. Each repo is in the folder `owner/name`, all of them side by side.
    pub code: Vec<RepoCommit>,
    /// The hidden checks to start from, for the run that writes them. It pushes only there.
    #[schema(required)]
    pub checks: Option<RepoCommit>,
    /// The change to review, on top of `code`. Empty for every other job.
    pub change: Vec<RepoCommit>,
    pub work: Work,
    /// After this moment the run can hand in nothing.
    #[serde(with = "rfc3339")]
    pub expires_at: OffsetDateTime,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Work {
    /// Lets an agent work on the prompt.
    Prompt { agent: Agent, prompt: String },
    /// Runs the hidden checks against the product. See `checks`.
    Check {
        /// Where the product answers.
        address: String,
        checks: RepoCommit,
        seed: i64,
        /// What the change was built on, to compare the maps.
        base: Vec<RepoCommit>,
    },
}

/// What `geo` sends at the end of a run. Sending it again changes nothing.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct HandIn {
    pub result: RunResult,
    /// What it did and why it failed, for the person and for the next run.
    pub summary: String,
    pub model_answered: Option<String>,
    pub cost_micro_usd: Option<i64>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum RunResult {
    Passed,
    /// The details of the issue.
    Planned {
        covers: Vec<Covered>,
        /// The repos to change, in the order in which they land.
        repos: Vec<RepoName>,
        /// Empty when the shape of the product stays the same.
        map_change: Vec<MapDifference>,
        /// The numbers of the issues that have to be closed first.
        blocked_by: Vec<i32>,
    },
    /// The commits that were pushed to core.
    Built {
        code: Vec<RepoCommit>,
    },
    /// Core knows the repo of the hidden checks, so a pod cannot name another one.
    ChecksWritten {
        commit: CommitHash,
        checks: Vec<WrittenCheck>,
    },
    /// What the hidden checks did before anything was built.
    Tried {
        checks: Vec<TriedCheck>,
        mistakes: Vec<PlantedMistake>,
    },
    /// What each hidden check said about the change. Core decides if it passed.
    Checked {
        results: Vec<CheckResult>,
        /// The difference between the map in the code and the one of its base.
        map: Vec<MapDifference>,
    },
    Failed,
    /// The change is not at fault, the hidden checks are.
    WrongCheck,
    /// The model refused to do it.
    Refused,
    /// The work could not be finished. The summary says why.
    BrokeOff,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WrittenCheck {
    pub name: String,
    pub proves: Vec<Covered>,
    pub kind: CheckKind,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CheckKind {
    /// Shows that something new works, so it fails before the feature is there.
    New,
    /// Shows that something old still works.
    Guard,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct TriedCheck {
    pub name: String,
    /// On main, where the feature is missing.
    pub on_main: Verdict,
    /// On a feature that is there but does nothing useful.
    pub on_stub: Verdict,
}

/// A mistake that was put into the product on purpose.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PlantedMistake {
    pub name: String,
    pub fate: Fate,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Fate {
    CaughtBy {
        check: String,
    },
    /// Why no check has to catch it.
    Accepted {
        reason: String,
    },
    Missed,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CheckResult {
    pub name: String,
    pub verdict: Verdict,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Verdict {
    Passed,
    Failed,
    /// It could not run, which says nothing about the product.
    Broken,
}
