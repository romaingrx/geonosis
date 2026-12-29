//! Core at work. Again and again it looks outside, and lets each issue take one step.
//!
//! What core saw is used for one step of each issue, and then it looks again. The model
//! checker of the kernel tries every order of events for exactly this.

mod outside;

use std::{
    collections::BTreeMap,
    error::Error,
    time::{Duration, SystemTimeError, UNIX_EPOCH},
};

use kernel::{
    ids::{IssueId, RunId},
    issues::Issue,
    repos::Commits,
    runs::{Cause, Job, Moment, Outcome, Place},
    steps::{Seen, Step},
};
use sqlx::{
    Connection as _, Either, PgConnection, PgPool,
    postgres::{PgAdvisoryLock, PgAdvisoryLockGuard},
};
use thiserror::Error;
use tokio::time::{error::Elapsed, sleep, timeout};

use self::outside::in_time;
pub use self::outside::{CodeHost, OutsideError, PodState, Pods};
use crate::{
    issues,
    numbers::IssueNumber,
    products::Product,
    runs,
    steps::{self, Sight, StepError, Taken},
};

/// The name of the lock that makes one server core. It must stay the same, because during an
/// update the old server and the new one both ask for it.
const LOCK: &str = "geonosis core";

#[derive(Clone, Debug)]
pub struct Reconciler<P, C> {
    pub pool: PgPool,
    pub products: Vec<Product>,
    pub pods: P,
    pub code_host: C,
    pub pace: Pace,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pace {
    /// The time between two looks when there was nothing to do.
    pub rest: Duration,
    /// How long one call outside may take.
    pub call_limit: Duration,
}

impl Default for Pace {
    fn default() -> Self {
        Self {
            rest: Duration::from_secs(2),
            call_limit: Duration::from_secs(10),
        }
    }
}

/// What stopped core or the step of one issue. The next round tries it again.
#[derive(Debug, Error)]
enum RoundError {
    #[error(transparent)]
    Step(#[from] StepError),
    #[error(transparent)]
    Outside(#[from] OutsideError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("the clock shows a time before 1970: {0}")]
    Clock(#[from] SystemTimeError),
    #[error("the connection that holds the lock gave no answer in time")]
    Lock(#[from] Elapsed),
    #[error("the run to launch has nothing that core can send")]
    NothingToLaunch,
}

impl<P: Pods, C: CodeHost> Reconciler<P, C> {
    /// Works until the future is dropped. That is safe at any moment, because the next core
    /// goes on from what is saved and what it sees outside.
    ///
    /// Of several servers, only one works. The others wait until it stops.
    pub async fn run(self) -> ! {
        loop {
            if let Err(error) = self.lead().await {
                report("core", &error);
            }
            sleep(self.pace.rest).await;
        }
    }

    /// Returns when another server is core, or when the lock may be lost.
    async fn lead(&self) -> Result<(), RoundError> {
        let mut connection = self.pool.acquire().await?;
        // Dropped halfway, `try_acquire` can leave the lock on a connection of the pool.
        connection.close_on_drop();
        // Not `acquire`: the pool ends a query that waits for long.
        let Either::Left(mut lock) = PgAdvisoryLock::new(LOCK).try_acquire(connection).await?
        else {
            return Ok(());
        };
        loop {
            if !self.round(&mut lock).await? {
                sleep(self.pace.rest).await;
            }
        }
    }

    /// Whether something was saved, so that more can follow at once.
    async fn round<L>(&self, lock: &mut PgAdvisoryLockGuard<L>) -> Result<bool, RoundError>
    where
        L: AsMut<PgConnection> + AsRef<PgConnection> + Send,
    {
        let pods = match self.look_at_pods().await {
            Ok(pods) => pods,
            Err(error) => {
                report("the pods", &error);
                return Ok(false);
            }
        };
        let mut is_saved = false;
        for product in &self.products {
            let main = self.look_at_main(product).await;
            for (id, number) in
                issues::in_progress(&self.pool, &product.name, pods.keys().copied()).await?
            {
                // Postgres gives the lock away when this connection breaks.
                timeout(self.pace.call_limit, lock.ping()).await??;
                match self.advance(product, (id, number), &pods, &main).await {
                    Ok(is_more) => is_saved |= is_more,
                    Err(error) => report(&format!("issue {number}"), &error),
                }
            }
        }
        Ok(is_saved)
    }

    async fn look_at_pods(&self) -> Result<BTreeMap<RunId, Seen>, OutsideError> {
        let pods = in_time(self.pace.call_limit, self.pods.list()).await?;
        // A run in a pod ends well only through what it hands in, and it does that first.
        let seen = |pod| match pod {
            PodState::Running => Seen::Running,
            PodState::Exited => Seen::Finished(Outcome::Broken(Cause::Lost)),
        };
        Ok(pods
            .into_iter()
            .map(|(run, pod)| (run, seen(pod)))
            .collect())
    }

    /// Leaves out a repo that does not answer. Only the issues that need it wait then.
    async fn look_at_main(&self, product: &Product) -> Commits {
        let mut main = Commits::new();
        for repo in &product.repos {
            match in_time(self.pace.call_limit, self.code_host.main(repo)).await {
                Ok(commit) => {
                    main.insert(repo.clone(), commit);
                }
                Err(error) => report(repo.as_str(), &error),
            }
        }
        main
    }

    /// Takes one step, and does it outside if it has to happen there. Returns whether
    /// something was saved.
    async fn advance(
        &self,
        product: &Product,
        (id, number): (IssueId, IssueNumber),
        pods: &BTreeMap<RunId, Seen>,
        main: &Commits,
    ) -> Result<bool, RoundError> {
        let sight = Sight {
            seen: self.look_at_runs(id, pods).await?,
            main: main.clone(),
            now: Moment(UNIX_EPOCH.elapsed()?.as_secs()),
        };
        let Taken { step, issue } = steps::take(&self.pool, product, number, sight).await?;
        match step {
            Step::Wait => Ok(false),
            // This follows the decision at once, so a pause that was saved before it counts.
            Step::Launch(run) => self.launch(product, &issue, run).await.map(|()| false),
            Step::Remove(run) => {
                in_time(self.pace.call_limit, self.pods.remove(run)).await?;
                Ok(false)
            }
            Step::Start(_)
            | Step::MarkStarted(_)
            | Step::End(..)
            | Step::Ask(_)
            | Step::GiveTo(_)
            | Step::Advance(_)
            | Step::Back { .. } => Ok(true),
        }
    }

    /// Adds what the code host knows about the runs of this issue. When it does not answer,
    /// the issue takes no step, because a run that nobody saw counts as never sent.
    async fn look_at_runs(
        &self,
        issue: IssueId,
        pods: &BTreeMap<RunId, Seen>,
    ) -> Result<BTreeMap<RunId, Seen>, RoundError> {
        let mut seen = pods.clone();
        let runs = runs::of_issue(&self.pool, issue).await?;
        for run in runs
            .iter()
            .filter(|run| run.is_open() && run.place == Place::Core)
        {
            if let Some(found) = in_time(self.pace.call_limit, self.code_host.look(run)).await? {
                seen.insert(run.id, found);
            }
        }
        Ok(seen)
    }

    async fn launch(&self, product: &Product, issue: &Issue, id: RunId) -> Result<(), RoundError> {
        let run = issue.run(id).ok_or(RoundError::NothingToLaunch)?;
        let limit = self.pace.call_limit;
        let sent = match (run.place, &run.job) {
            (Place::Pod, _) => in_time(limit, self.pods.start(product, run)).await,
            (Place::Core, Job::Combine { intent, base }) => {
                let combination = issue
                    .combination(*intent)
                    .ok_or(RoundError::NothingToLaunch)?;
                let combine = self.code_host.combine(product, id, &combination, base);
                in_time(limit, combine).await
            }
            (Place::Core, Job::Land(landing)) => {
                in_time(limit, self.code_host.land(id, landing)).await
            }
            (Place::Core | Place::Local(_), _) => return Err(RoundError::NothingToLaunch),
        };
        Ok(sent?)
    }
}

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
fn report(what: &str, error: &dyn Error) {
    eprintln!("{what}: {error}");
}
