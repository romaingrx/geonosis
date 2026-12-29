//! How `geo` works on a run.
//!
//! In a pod, it finds the address of core in [`ADDRESS`] and the token of its run in
//! [`TOKEN`]. It gets an [`Assignment`] and sends one [`HandIn`]. Core is also the git
//! remote for the code: a pod pushes its commits to core, and only core pushes them to
//! the code host. The pod with the product gets no token and asks for nothing.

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

/// The setting with the address of core.
pub const ADDRESS: &str = "GEONOSIS_ADDRESS";
/// The setting with the token of the run, which ends with it.
pub const TOKEN: &str = "GEONOSIS_TOKEN";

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
    /// What it did and why it failed. None until it ends, and until the issue is closed
    /// when it could tell something about the hidden checks.
    #[schema(required)]
    pub summary: Option<String>,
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
    TryAccess,
    Build,
    Check,
    Judge,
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

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum RunStatus {
    Asked,
    Started,
    Passed,
    Failed,
    WrongCheck,
    /// It asked a person something.
    NeedsAnswer,
    /// The pod was lost, too late or refused. It says nothing about the change.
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
    /// It asked a person something. The answer starts its job again.
    NeedsAnswer,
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
    /// The code to start from.
    pub code: Vec<RepoCommit>,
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
        /// The number of its goal. None for work that restores a promise.
        goal: Option<i32>,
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
    /// Ends the run. The answer starts a new one that goes on from here.
    NeedsAnswer {
        question: String,
        /// What the owner of the issue can pick. Own words are always possible.
        options: Vec<String>,
        /// A plan has none. A build names each repo of its base, with the commit it pushed or else
        /// the one of the base.
        code: Vec<RepoCommit>,
    },
    /// The model refused to do it.
    Refused,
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
