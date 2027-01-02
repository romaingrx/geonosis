use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    comments::{CommentReply, NamedComment},
    decisions::{AnswerReason, Topic},
    issues::{IssuePlan, IssueState},
    runs::{Cause, Job, Outcome},
    times::Timestamp,
};

/// Something that happened to an issue, to one of its runs or to a question about it. It
/// never changes.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssueEvent {
    pub id: Uuid,
    pub at: Timestamp,
    pub by: Author,
    pub change: IssueChange,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Author {
    Person {
        name: String,
    },
    /// An agent, or Geonosis itself.
    App {
        name: String,
        /// For whom it did it.
        #[schema(required)]
        person: Option<String>,
    },
}

/// What speaks against a build.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Setback {
    /// The build gave up.
    Build {
        run: Uuid,
    },
    Review {
        run: Uuid,
    },
    /// Checks that main of the repo requires.
    RequiredChecks {
        run: Uuid,
    },
    /// The map in the code is not true, or nobody can compare it.
    Map {
        run: Uuid,
    },
    HiddenChecks,
    LiveCheck,
    /// It did not fit together with main.
    Conflict,
    /// The plan changes the map, and the build did not.
    SameMap,
    /// A person refused to merge this version.
    Refused {
        version: String,
    },
}

/// What was different after it. `from` is the value before, and `to` the one after.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum IssueChange {
    Created,
    Advanced {
        from: IssueState,
        to: IssueState,
    },
    WentBack {
        from: IssueState,
        to: IssueState,
        /// Whether it counts as a failure of the builder.
        failed: bool,
    },
    /// One reason why it went back to its builder.
    SetBack {
        because: Setback,
    },
    /// It has another owner.
    Reassigned {
        from: String,
        to: String,
    },
    /// Its next runs get the agents of another version of the setup.
    SetupMoved {
        from: i32,
        to: i32,
    },
    /// Closed without a change to the product.
    Dropped {
        from: IssueState,
        reason: String,
    },
    Planned {
        /// None before the first plan.
        #[schema(required)]
        from: Option<IssuePlan>,
        to: IssuePlan,
    },
    RunAsked {
        run: Uuid,
        job: Job,
    },
    RunStarted {
        run: Uuid,
        job: Job,
    },
    /// The person who builds it has more time.
    RunRenewed {
        run: Uuid,
        job: Job,
        from: Timestamp,
        to: Timestamp,
    },
    RunEnded {
        run: Uuid,
        job: Job,
        outcome: Outcome,
        /// Only for a broken run.
        #[schema(required)]
        cause: Option<Cause>,
    },
    Asked {
        decision: Uuid,
        topic: Topic,
        question: String,
        person: String,
    },
    /// Another person has to answer it.
    QuestionReassigned {
        decision: Uuid,
        question: String,
        from: String,
        to: String,
    },
    Answered {
        decision: Uuid,
        topic: Topic,
        question: String,
        /// One of the options, or own words for the question of a run.
        option: String,
        /// None when a person said yes and gave no reason.
        #[schema(required)]
        reason: Option<AnswerReason>,
    },
    Commented {
        comment: NamedComment,
    },
    CommentReplied {
        comment: NamedComment,
        reply: CommentReply,
    },
    CommentResolved {
        comment: NamedComment,
    },
    CommentReopened {
        comment: NamedComment,
    },
}
