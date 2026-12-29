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
use serde::Serialize;
use uuid::Uuid;

use crate::{
    history::{Entry, Fact, FromTo, Subject},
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
    store::{forget_failures, in_progress},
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
        let created = Created { id: self.id.uuid() };
        Entry::new(&self.product, Subject::Issue(self.number), &created)
    }
}

impl Saved {
    fn entry(&self, fact: &impl Fact) -> sqlx::Result<Entry> {
        Entry::new(&self.product, Subject::Issue(self.number), fact)
    }
}

#[derive(Serialize)]
struct Created {
    id: Uuid,
}

impl Fact for Created {
    const NAME: &'static str = "issue.created";
    const VERSION: i32 = 1;
}

const fn states(from: IssueState, to: IssueState) -> FromTo<wire::IssueState> {
    FromTo {
        from: issue_state(from),
        to: issue_state(to),
    }
}

#[derive(Serialize)]
struct Advanced {
    state: FromTo<wire::IssueState>,
}

impl Advanced {
    const fn new(from: IssueState, to: IssueState) -> Self {
        Self {
            state: states(from, to),
        }
    }
}

impl Fact for Advanced {
    const NAME: &'static str = "issue.advanced";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct WentBack {
    state: FromTo<wire::IssueState>,
    /// Whether it counts as a failure of the builder.
    failed: bool,
}

impl WentBack {
    fn new(from: IssueState, to: IssueState, blame: Blame) -> Self {
        Self {
            state: states(from, to),
            failed: blame == Blame::Build,
        }
    }
}

impl Fact for WentBack {
    const NAME: &'static str = "issue.went_back";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Reassigned {
    owner: FromTo<Uuid>,
}

impl Reassigned {
    fn new(from: PersonId, to: PersonId) -> Self {
        Self {
            owner: FromTo {
                from: from.uuid(),
                to: to.uuid(),
            },
        }
    }
}

impl Fact for Reassigned {
    const NAME: &'static str = "issue.reassigned";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Dropped {
    state: FromTo<wire::IssueState>,
}

impl Dropped {
    const fn new(from: IssueState) -> Self {
        Self {
            state: states(from, IssueState::Closed),
        }
    }
}

impl Fact for Dropped {
    const NAME: &'static str = "issue.dropped";
    const VERSION: i32 = 1;
}

/// The report of a run keeps the plan that it handed in.
#[derive(Serialize)]
pub(crate) struct Planned {
    /// None before the first plan.
    plan: FromTo<Option<Uuid>>,
}

impl Planned {
    pub(crate) fn new(from: Option<RunId>, to: RunId) -> Self {
        Self {
            plan: FromTo {
                from: from.map(RunId::uuid),
                to: Some(to.uuid()),
            },
        }
    }
}

impl Fact for Planned {
    const NAME: &'static str = "issue.planned";
    const VERSION: i32 = 1;
}
