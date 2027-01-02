use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{commits::PartDifference, issues::Issue, products::ProductName, times::Timestamp};

/// A question for one person, or something that an agent decided alone.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    pub id: Uuid,
    pub product: ProductName,
    pub subject: DecisionSubject,
    /// Names exactly what the answer covers, such as a commit.
    pub version: String,
    pub question: String,
    /// `yes` and `no` for each approval. The question of a run can have none.
    pub options: Vec<String>,
    pub state: DecisionState,
}

/// The questions that wait for one person, from old to new.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct OpenDecisions {
    pub items: Vec<OpenDecision>,
}

/// A question that waits for an answer, and the issue whose page asks it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct OpenDecision {
    pub id: Uuid,
    pub topic: Topic,
    pub question: String,
    /// The goal, when the question is about one. The answer then serves all of its issues.
    #[schema(required)]
    pub goal: Option<i32>,
    pub issue: Issue,
    pub asked_at: Timestamp,
}

/// What the decision is about. Goals and issues are named by their number.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DecisionSubject {
    Goal {
        goal: i32,
    },
    MapChange {
        issue: i32,
    },
    Merge {
        issue: i32,
        /// The parts that the answer covers, in the order in which they land.
        code: Vec<PartDifference>,
    },
    /// Lets one run use something that its profile does not allow.
    Access {
        run: Uuid,
    },
    Question {
        #[schema(required)]
        issue: Option<i32>,
        /// The run that asked, or that got nowhere. The answer lets its job try again.
        #[schema(required)]
        run: Option<Uuid>,
    },
    /// Who was wrong when a hidden check failed.
    FailedCheck {
        issue: i32,
        run: Uuid,
        /// None after the answer, and for somebody who cannot answer.
        #[schema(required)]
        found: Option<FailedChecks>,
    },
    /// Stops or continues all new work and merges of a product.
    Pause,
    /// Whether a product merges alone.
    Trust,
}

/// What a person reads before they say who was wrong.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FailedChecks {
    /// Empty when the checks could not start, such as when the change does not build.
    pub names: Vec<String>,
    /// What the run said.
    #[schema(required)]
    pub summary: Option<String>,
}

/// The kind of a [`DecisionSubject`].
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Topic {
    Goal,
    MapChange,
    Merge,
    Access,
    Question,
    FailedCheck,
    Pause,
    Trust,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DecisionState {
    /// Waits for the person with this login.
    Open { asked: String },
    Answered {
        /// None when nobody was asked, because an agent or core decided alone.
        #[schema(required)]
        asked: Option<String>,
        answer: Answer,
    },
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Answer {
    /// One of the options, or own words for the question of a run.
    pub option: String,
    /// None when a person said yes and gave no reason.
    #[schema(required)]
    pub reason: Option<AnswerReason>,
    pub by: Answerer,
    pub at: Timestamp,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Answerer {
    Person {
        login: String,
    },
    /// An agent on this person's own machine.
    Geo {
        login: String,
    },
    Run {
        run: Uuid,
    },
    Core,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewAnswer {
    /// The version that the person read. When it changed since, the answer is refused.
    pub version: String,
    pub option: String,
    /// Only a yes to an approval needs none.
    #[schema(required, min_length = 1)]
    #[serde(deserialize_with = "Option::deserialize")]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AnswerReason {
    Shown {
        text: String,
    },
    /// Until the issue is closed, because it could tell a builder about the hidden checks.
    Hidden,
}
