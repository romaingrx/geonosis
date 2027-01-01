mod change;
mod feed;
mod planning;
mod routes;
mod saved;
mod service;
mod store;

use api::issues as wire;
use kernel::{
    ids::{IssueId, PersonId, RunId},
    issues::{IssueState, Title},
    products::ProductName,
    steps::Blame,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    history::{Entry, FromTo, Subject},
    keys::Key as _,
    numbers::{GoalNumber, IssueNumber},
    people::Login,
    wire::issue_state,
};

pub use self::{
    planning::InvalidPlan,
    service::{DropError, Issues},
};
pub(crate) use self::{
    planning::Plan,
    routes::{Contract, routes},
    saved::{Saved, lock},
    store::{Planned, forget_failures, in_progress, planned},
};

pub(crate) struct Issue {
    pub(crate) id: IssueId,
    pub(crate) number: IssueNumber,
    pub(crate) product: ProductName,
    pub(crate) title: Title,
    pub(crate) state: IssueState,
    pub(crate) owner: Login,
    pub(crate) goal: Option<GoalNumber>,
}

impl Issue {
    fn created(&self) -> sqlx::Result<Entry> {
        let created = IssueFact::Created { id: self.id.uuid() };
        Entry::new(&self.product, self.number, &created)
    }
}

impl Planned {
    pub(crate) fn owner(&self) -> PersonId {
        self.owner.into()
    }

    /// For the one commit that lands.
    pub(crate) fn commit_message(&self) -> String {
        format!(
            "{}\n\nGeonosis issue {}\n",
            self.title.as_str(),
            self.number
        )
    }
}

impl Saved {
    fn entry(&self, fact: &IssueFact) -> sqlx::Result<Entry> {
        Entry::new(&self.product, self.number, fact)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum IssueFact {
    #[serde(rename = "issue.created")]
    Created { id: Uuid },
    #[serde(rename = "issue.advanced")]
    Advanced { state: FromTo<wire::IssueState> },
    #[serde(rename = "issue.went_back")]
    WentBack {
        state: FromTo<wire::IssueState>,
        /// Whether it counts as a failure of the builder.
        failed: bool,
    },
    #[serde(rename = "issue.reassigned")]
    Reassigned { owner: FromTo<Uuid> },
    #[serde(rename = "issue.dropped")]
    Dropped { state: FromTo<wire::IssueState> },
    /// Names the run that handed in the plan. Its report keeps the plan.
    #[serde(rename = "issue.planned")]
    Planned {
        /// From none before the first plan.
        plan: FromTo<Option<Uuid>, Uuid>,
    },
}

impl IssueFact {
    const fn advanced(from: IssueState, to: IssueState) -> Self {
        Self::Advanced {
            state: states(from, to),
        }
    }

    fn went_back(from: IssueState, to: IssueState, blame: Blame) -> Self {
        Self::WentBack {
            state: states(from, to),
            failed: blame == Blame::Build,
        }
    }

    fn reassigned(from: PersonId, to: PersonId) -> Self {
        Self::Reassigned {
            owner: FromTo::ids(from, to),
        }
    }

    const fn dropped(from: IssueState) -> Self {
        Self::Dropped {
            state: states(from, IssueState::Closed),
        }
    }

    pub(crate) fn planned(from: Option<RunId>, to: RunId) -> Self {
        Self::Planned {
            plan: FromTo {
                from: from.map(RunId::uuid),
                to: to.uuid(),
            },
        }
    }

    fn people(&self) -> Vec<Uuid> {
        match self {
            Self::Reassigned { owner } => vec![owner.from, owner.to],
            Self::Created { .. }
            | Self::Advanced { .. }
            | Self::WentBack { .. }
            | Self::Dropped { .. }
            | Self::Planned { .. } => Vec::new(),
        }
    }
}

const fn states(from: IssueState, to: IssueState) -> FromTo<wire::IssueState> {
    FromTo {
        from: issue_state(from),
        to: issue_state(to),
    }
}

impl Subject for IssueNumber {
    type Fact = IssueFact;

    const KIND: &'static str = "issue";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.to_string()
    }
}
