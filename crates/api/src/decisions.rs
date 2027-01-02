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
    pub input: Input,
    pub state: DecisionState,
}

/// How a person can answer. The server saves it and the page draws it, so another way to answer
/// is one more kind.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Input {
    /// Only one of these.
    Pick { options: Vec<String> },
    /// One of these, or own words.
    Write { suggestions: Vec<String> },
}

/// What a run asks the owner of its issue, and what an agent writes to ask it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewQuestion {
    /// What you have to know, in words that are clear without the code.
    #[schema(min_length = 1, max_length = 2_000)]
    pub question: String,
    /// Answers to pick from, if there are any, each with at most 200 characters. The person can
    /// also answer in own words.
    #[schema(max_items = 10)]
    #[serde(default)]
    pub suggestions: Vec<String>,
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
        asker: Asker,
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

/// The answer lets the job of the run try again.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Asker {
    Run {
        run: Uuid,
    },
    /// About a run that got nowhere, or about the whole issue.
    Core {
        #[schema(required)]
        run: Option<Uuid>,
    },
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
    /// One of the options, or own words where the question takes them.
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
    #[schema(min_length = 1, max_length = 10_000)]
    pub option: String,
    /// Only a yes to an approval needs none.
    #[schema(required, min_length = 1, max_length = 10_000)]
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
