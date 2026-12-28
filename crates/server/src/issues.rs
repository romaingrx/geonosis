mod planning;
mod routes;
mod saved;
mod service;
mod store;

use api::issues as wire;
use kernel::{
    ids::IssueId,
    issues::{IssueState, Title},
    products::ProductName,
};
use serde::Serialize;
use uuid::Uuid;

use crate::{
    history::Fact,
    numbers::{GoalNumber, IssueNumber},
    people::Login,
};

pub use self::{
    planning::InvalidPlan,
    service::{DropError, Issues},
};
pub(crate) use self::{
    planning::Plan,
    routes::{Contract, routes},
    saved::{Saved, lock},
    store::forget_failures,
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

impl Fact for WentBack {
    const NAME: &'static str = "issue.went_back";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Dropped;

impl Fact for Dropped {
    const NAME: &'static str = "issue.dropped";
    const VERSION: i32 = 1;
}
