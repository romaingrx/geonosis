//! How `geo` works on a run.
//!
//! It reads the file of a token again each time: a token lasts only minutes, and Kubernetes
//! writes the next one into the same file. Core is also the git remote of a pod, and only
//! core pushes to the code host.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    changes::Covered,
    checks::FilePath,
    commits::{BuiltPart, CommitHash, RepoCommit},
    maps::MapDifference,
    products::ProductName,
    repos::RepoName,
    times::Timestamp,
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
    /// Where the agent comes from. None without one, when a person chose it, and for a run from
    /// before there were versions.
    #[schema(required)]
    pub setup: Option<RunSetup>,
    /// Differs from the model of the agent when the provider answered with another one.
    #[schema(required)]
    pub model_answered: Option<String>,
    /// In millionths of a US dollar.
    #[schema(required)]
    pub cost_micro_usd: Option<i64>,
    /// None when it said nothing.
    #[schema(required)]
    pub summary: Option<RunSummary>,
    /// None for a step without an agent.
    #[schema(required)]
    pub conversation: Option<RunConversation>,
    /// The version of the description that its agent read. None for an agent that reads none.
    #[schema(required, minimum = 1)]
    pub description: Option<i32>,
    pub created_at: Timestamp,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RunSetup {
    /// The version of the setup of its product.
    #[schema(minimum = 1)]
    pub version: i32,
    /// The name of its agent in that version.
    pub agent: String,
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
    /// Compares the map of a change that has no hidden checks.
    Compare,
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
        /// Whether a person can comment on some words of it.
        can_be_quoted: bool,
    },
    /// Until the issue is closed, because it could tell something about the hidden checks.
    Hidden,
}

/// What core kept of the conversation of an agent.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "state", rename_all = "snake_case", deny_unknown_fields)]
pub enum RunConversation {
    Complete {
        bytes: u64,
    },
    /// The agent is still at work, or the end did not reach core.
    Incomplete {
        bytes: u64,
    },
    /// Until the issue is closed, because it could tell something about the hidden checks.
    Hidden {
        bytes: u64,
    },
    /// Core has nothing of it.
    Missing,
}

impl RunConversation {
    /// Core keeps no more of one run.
    pub const MAX_BYTES: u64 = 200_000_000;
}

/// The texts of a file, one after the other, are that file as the harness wrote it, except that
/// `[token]` stands for each token of the run, and U+FFFD for what is no text.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ConversationPiece {
    Text {
        /// Its path in the folder of the harness.
        #[schema(value_type = String)]
        file: FilePath,
        text: String,
    },
    /// Nothing is missing before it, and nothing comes after it.
    End,
}

impl ConversationPiece {
    pub const MAX_TEXT_BYTES: usize = 64 * 1024;
}

/// A [`ConversationPiece`], as people read it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum KeptPiece {
    Text {
        /// Its path in the folder of the harness.
        #[schema(value_type = String)]
        file: FilePath,
        text: String,
    },
    /// Nothing is missing before it, and nothing comes after it.
    End,
    /// Core cannot read this one any more.
    Broken,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ConversationPage {
    pub items: Vec<KeptPiece>,
    /// The cursor of what comes after these, also when nothing did yet.
    pub next: String,
}

/// What `geo` sends while an agent works. Sending it again changes nothing.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ConversationPart {
    /// The `next` of the part before, or 0.
    pub position: u64,
    pub pieces: Vec<ConversationPiece>,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Kept {
    /// Where the next part starts.
    pub next: u64,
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
    /// The hidden checks, for a run that writes or runs them.
    #[schema(required)]
    pub checks: Option<RepoCommit>,
    /// The change to review or to check, on top of `code`. Empty for every other job.
    pub change: Vec<RepoCommit>,
    pub work: Work,
    /// After this moment the run can hand in nothing.
    pub expires_at: Timestamp,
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
        names: Vec<String>,
    },
    /// Compares the map of the change with the one of its base. No agent works.
    Compare,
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
        /// The repos to change.
        repos: Vec<RepoName>,
        /// Empty when the shape of the product stays the same.
        map_change: Vec<MapDifference>,
        /// The numbers of the issues that have to be closed first.
        blocked_by: Vec<i32>,
    },
    /// The commits that were pushed to core, in the order in which they land.
    Built {
        code: Vec<BuiltPart>,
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
    /// What the run of a comparison found.
    Compared {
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
