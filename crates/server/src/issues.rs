mod planning;
mod routes;
mod saved;
mod service;
mod store;

use api::issues as wire;
use kernel::{
    ids::{IssueId, PersonId},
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

#[derive(Serialize)]
struct Advanced {
    to: wire::IssueState,
}

impl Advanced {
    const fn new(to: IssueState) -> Self {
        Self {
            to: issue_state(to),
        }
    }
}

impl Fact for Advanced {
    const NAME: &'static str = "issue.advanced";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct WentBack {
    to: wire::IssueState,
    /// Whether it counts as a failure of the builder.
    failed: bool,
}

impl WentBack {
    fn new(to: IssueState, blame: Blame) -> Self {
        Self {
            to: issue_state(to),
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
struct Dropped;

impl Fact for Dropped {
    const NAME: &'static str = "issue.dropped";
    const VERSION: i32 = 1;
}
