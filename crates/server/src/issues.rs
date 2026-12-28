mod planning;
mod routes;
mod saved;
mod service;
mod store;

use kernel::{ids::IssueId, issues::IssueState};
use serde::Serialize;
use uuid::Uuid;

use crate::history::Fact;

pub use self::{
    planning::InvalidPlan,
    service::{DropError, drop},
};
pub(crate) use self::{
    planning::Plan,
    routes::{Contract, routes},
    saved::{Saved, lock},
    service::{advance, go_back},
    store::forget_failures,
};

pub(crate) struct Issue {
    pub(crate) id: IssueId,
    pub(crate) number: i32,
    pub(crate) product: String,
    pub(crate) title: String,
    pub(crate) state: IssueState,
    pub(crate) owner: String,
    /// The number of its goal.
    pub(crate) goal: Option<i32>,
}

#[derive(Serialize)]
struct Created {
    id: Uuid,
}

impl Fact for Created {
    const NAME: &'static str = "issue.created";
    const VERSION: i32 = 1;
}
