use serde::{Deserialize, Serialize};
use time::{OffsetDateTime, serde::rfc3339};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    decisions::Topic,
    issues::{IssuePlan, IssueState},
    runs::{Cause, Job, Outcome},
};

/// Something that happened to an issue, to one of its runs or to a question about it. It
/// never changes.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct IssueEvent {
    pub id: Uuid,
    #[serde(with = "rfc3339")]
    pub at: OffsetDateTime,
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
    /// It has another owner.
    Reassigned {
        from: String,
        to: String,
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
        #[serde(with = "rfc3339")]
        from: OffsetDateTime,
        #[serde(with = "rfc3339")]
        to: OffsetDateTime,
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
        /// None when nobody was asked, because an agent or core decided alone.
        #[schema(required)]
        person: Option<String>,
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
        /// One of the options.
        option: String,
        reason: String,
    },
}
