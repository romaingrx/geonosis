//! What core needs from outside.

use std::{collections::BTreeMap, error::Error, fmt::Debug, net::SocketAddr, time::Duration};

use async_trait::async_trait;
use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Commits, Edit, Repo},
    runs::{Landing, Moment, Run},
    steps::{Launch, Seen},
};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use crate::products::Product;

#[derive(Debug, Error)]
pub enum OutsideError {
    #[error("a call outside failed: {0}")]
    Failed(#[source] Box<dyn Error + Send + Sync>),
    #[error("a call outside got no answer in time")]
    Silent(#[from] Elapsed),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PodState {
    /// It exists and has not ended, also when it still has to start.
    Running,
    /// It ended, or it never got all of its pods and will not get them any more.
    Exited,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PodsOfRun {
    pub state: PodState,
    /// The id, because a name can move. None until all pods have started from the same one.
    pub image: Option<String>,
}

/// Where agents and checks work. A run can have more than one pod, see `Job::facts` in the
/// kernel, but here they count as one.
///
/// Core can stop waiting for any call, and then make it again.
#[async_trait]
pub trait Pods: Send + Sync {
    /// Every pod that there is. One that is left out counts as lost, so when this cannot see
    /// all of them, it has to fail.
    async fn list(&self) -> Result<BTreeMap<RunId, PodsOfRun>, OutsideError>;

    /// Does nothing when the run has its pod already.
    async fn start(&self, product: &Product, run: &Run) -> Result<(), OutsideError>;

    /// Does nothing when the pod is gone already.
    async fn remove(&self, run: RunId) -> Result<(), OutsideError>;
}

/// Where the product of a run answers.
#[async_trait]
pub trait ProductPods: Debug + Send + Sync {
    /// None while its pod does not run.
    async fn address(&self, run: RunId) -> Result<Option<SocketAddr>, OutsideError>;
}

/// How a run stands that core sent to the code host.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Progress {
    pub seen: Seen,
    /// What a person and the next builder can read about its end. Never empty.
    pub summary: Option<String>,
}

impl From<Seen> for Progress {
    fn from(seen: Seen) -> Self {
        Self {
            seen,
            summary: None,
        }
    }
}

/// Where the code is. It combines commits and moves main.
///
/// Core can stop waiting for any call, and then make it again.
#[async_trait]
pub trait CodeHost: Send + Sync {
    /// The newest commit of the main branch.
    async fn main_commit(&self, repo: &Repo) -> Result<CommitHash, OutsideError>;

    /// Does what is left of a run that was sent, which can move main, and tells how it stands.
    ///
    /// None only when nothing can come from this run any more, unless it is sent again. Core
    /// may then give it up. Any other run comes to an end without being sent again. Core does
    /// not end a landing that is seen as running, so the code host does at its time limit.
    async fn carry_on(&self, run: &Run, now: Moment) -> Result<Option<Progress>, OutsideError>;

    /// Makes one commit for each edit, on top of the commit in `base`. A repo without an edit
    /// keeps its commit of `base`. When one edit does not fit, the run ends as
    /// `Outcome::Failed`. Does nothing when the run is visible to [`Self::carry_on`] already.
    async fn combine(
        &self,
        run: RunId,
        edits: &BTreeMap<Repo, Edit>,
        base: &Commits,
    ) -> Result<(), OutsideError>;

    /// Asks for main to move, and only from the commit that the landing names.
    /// [`Self::carry_on`] brings it to its end, and must show the run before main can move.
    /// Does nothing when the run is visible already.
    async fn start_landing(&self, run: RunId, landing: &Landing) -> Result<(), OutsideError>;
}

/// The only way for core to call outside, so that no call can hold it up for long.
#[derive(Clone, Debug)]
pub(super) struct Outside<P, C> {
    pods: P,
    code_host: C,
    limit: Duration,
}

impl<P: Pods, C: CodeHost> Outside<P, C> {
    pub(super) const fn new(pods: P, code_host: C, limit: Duration) -> Self {
        Self {
            pods,
            code_host,
            limit,
        }
    }

    pub(super) async fn pods(&self) -> Result<BTreeMap<RunId, PodsOfRun>, OutsideError> {
        timeout(self.limit, self.pods.list()).await?
    }

    pub(super) async fn main_commit(&self, repo: &Repo) -> Result<CommitHash, OutsideError> {
        timeout(self.limit, self.code_host.main_commit(repo)).await?
    }

    pub(super) async fn carry_on(
        &self,
        run: &Run,
        now: Moment,
    ) -> Result<Option<Progress>, OutsideError> {
        timeout(self.limit, self.code_host.carry_on(run, now)).await?
    }

    pub(super) async fn launch(
        &self,
        product: &Product,
        launch: &Launch,
    ) -> Result<(), OutsideError> {
        let edits;
        let sent = match launch {
            Launch::Pod(run) => self.pods.start(product, run),
            Launch::Combine {
                run,
                combination,
                base,
            } => {
                edits = combination.edits(base);
                self.code_host.combine(*run, &edits, base)
            }
            Launch::Land { run, landing } => self.code_host.start_landing(*run, landing),
        };
        timeout(self.limit, sent).await?
    }

    pub(super) async fn remove(&self, run: RunId) -> Result<(), OutsideError> {
        timeout(self.limit, self.pods.remove(run)).await?
    }
}
