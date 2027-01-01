//! Core at work. Again and again it looks outside, and lets each issue take one step.
//!
//! What core saw is used for one step of each issue, and then it looks again. The model
//! checker of the kernel tries every order of events for exactly this.

mod leader;
mod outside;

use std::{
    collections::BTreeMap,
    error::Error,
    num::NonZeroU32,
    time::{Duration, SystemTimeError},
};

use kernel::{
    ids::{IssueId, RunId},
    repos::Commits,
    runs::{Cause, Moment, Outcome, Place},
    steps::{Seen, Step},
};
use sqlx::PgPool;
use thiserror::Error;
use tokio::time::sleep;

pub use self::outside::{CodeHost, OutsideError, PodState, Pods, PodsOfRun, ProductPods, Progress};
use self::{
    leader::{Leader, LeaderError},
    outside::Outside,
};
use crate::{
    issues, moments,
    numbers::IssueNumber,
    products::{Product, Products},
    runs,
    steps::{self, Sight, StepError},
};

#[derive(Clone, Debug)]
pub struct Reconciler<P, C> {
    pool: PgPool,
    products: Products,
    /// How many runs may work in pods at the same time, of all these products together.
    run_limit: NonZeroU32,
    outside: Outside<P, C>,
    pace: Pace,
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
    Leader(#[from] LeaderError),
    #[error(transparent)]
    Step(#[from] StepError),
    #[error(transparent)]
    Outside(#[from] OutsideError),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
    #[error("the clock shows a time before 1970: {0}")]
    Clock(#[from] SystemTimeError),
}

impl<P: Pods, C: CodeHost> Reconciler<P, C> {
    #[must_use]
    pub const fn new(
        pool: PgPool,
        products: Products,
        run_limit: NonZeroU32,
        pods: P,
        code_host: C,
        pace: Pace,
    ) -> Self {
        Self {
            pool,
            products,
            run_limit,
            outside: Outside::new(pods, code_host, pace.call_limit),
            pace,
        }
    }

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
        let Some(mut leader) = Leader::elect(&self.pool, self.pace.call_limit).await? else {
            return Ok(());
        };
        loop {
            if !self.round(&mut leader).await? {
                sleep(self.pace.rest).await;
            }
        }
    }

    /// Whether something was saved, so that more can follow at once.
    async fn round(&self, leader: &mut Leader) -> Result<bool, RoundError> {
        let pods = match self.outside.pods().await {
            Ok(pods) => pods,
            Err(error) => {
                report("the pods", &error);
                return Ok(false);
            }
        };
        let images = pods
            .iter()
            .filter_map(|(run, pods)| Some((*run, pods.image.clone()?)));
        runs::save_images(&self.pool, images).await?;
        let pods = seen(&pods);
        let mut is_saved = false;
        for product in self.products.iter() {
            let main = self.look_at_main(product).await;
            for (id, number) in
                issues::in_progress(&self.pool, &product.name, pods.keys().copied()).await?
            {
                leader.confirm().await?;
                match self.advance(product, (id, number), &pods, &main).await {
                    Ok(is_more) => is_saved |= is_more,
                    Err(error) => report(&format!("issue {number}"), &error),
                }
            }
        }
        Ok(is_saved)
    }

    /// Leaves out a repo that does not answer. Only the issues that need it wait then.
    async fn look_at_main(&self, product: &Product) -> Commits {
        let mut main = Commits::new();
        for repo in product.repos.iter().chain([&product.checks_repo]) {
            match self.outside.main_commit(repo).await {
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
        let now = moments::now()?;
        let (seen, summaries) = self.carry_on_runs(id, pods, now).await?;
        let sight = Sight {
            seen,
            summaries,
            main: main.clone(),
            now,
            has_room: runs::open_in_pods(&self.pool, &self.products).await?
                < i64::from(self.run_limit.get()),
        };
        match steps::take(&self.pool, product, number, sight).await? {
            Step::Wait => Ok(false),
            // This follows the decision at once, so a pause that was saved before it counts.
            Step::Launch(launch) => {
                self.outside.launch(product, &launch).await?;
                Ok(false)
            }
            Step::Remove(run) => {
                self.outside.remove(run).await?;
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

    /// Lets the code host go on with the runs of this issue, and adds how they stand. When it
    /// does not answer, the issue takes no step, because a run that nobody saw counts as never
    /// sent.
    async fn carry_on_runs(
        &self,
        issue: IssueId,
        pods: &BTreeMap<RunId, Seen>,
        now: Moment,
    ) -> Result<(BTreeMap<RunId, Seen>, BTreeMap<RunId, String>), RoundError> {
        let mut seen = pods.clone();
        let mut summaries = BTreeMap::new();
        let runs = runs::of_issue(&self.pool, issue).await?;
        for run in runs
            .iter()
            .filter(|run| run.is_open() && run.place == Place::Core)
        {
            if let Some(found) = self.outside.carry_on(run, now).await? {
                seen.insert(run.id, found.seen);
                summaries.extend(found.summary.map(|summary| (run.id, summary)));
            }
        }
        Ok((seen, summaries))
    }
}

fn seen(pods: &BTreeMap<RunId, PodsOfRun>) -> BTreeMap<RunId, Seen> {
    // A run in a pod ends well only through what it hands in, and it does that first.
    let seen = |state| match state {
        PodState::Running => Seen::Running,
        PodState::Exited => Seen::Finished(Outcome::Broken(Cause::Lost)),
    };
    pods.iter()
        .map(|(run, pods)| (*run, seen(pods.state)))
        .collect()
}

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
fn report(what: &str, error: &dyn Error) {
    eprintln!("{what}: {error}");
}
