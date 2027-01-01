//! Pods and a code host in memory, for a core that works by itself.

use std::{
    collections::{BTreeMap, BTreeSet, btree_map::Entry},
    future::pending,
    io, iter, mem,
    num::NonZeroU32,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use async_trait::async_trait;
use kernel::{
    actors::Caller,
    commits::CommitHash,
    ids::{PersonId, RunId},
    repos::{Commits, Edit, Part, Repo},
    runs::{Cause, Job, Landing, Moment, Outcome, Output, Run, Status},
    steps::Seen,
};
use server::{
    decisions::Decisions,
    products::Product,
    reconciler::{CodeHost, OutsideError, Pace, PodState, Pods, PodsOfRun, Progress, Reconciler},
    runs::HandInError,
};
use sqlx::PgPool;
use tokio::{sync::Notify, time::sleep};

use crate::work::{Work, checks_repo, commit, reason, repo, service};

pub(crate) const PACE: Pace = Pace {
    rest: Duration::from_millis(5),
    call_limit: Duration::from_secs(5),
};

const IMAGE: &str = "sha256:1";

/// Every copy shows the same world.
#[derive(Clone)]
pub(crate) struct Outside {
    world: Arc<Mutex<World>>,
    stopped: Arc<Notify>,
    pub(crate) run_limit: NonZeroU32,
}

pub(crate) struct World {
    pub(crate) main: Commits,
    pub(crate) pods: BTreeMap<RunId, (Job, PodState)>,
    /// Without a landing, it combines.
    pub(crate) code: BTreeMap<RunId, (Option<Landing>, Seen)>,
    pub(crate) combined: Vec<(Vec<Edit>, Commits)>,
    /// The runs that really started, once for each time.
    pub(crate) started: Vec<RunId>,
    pub(crate) landed: Vec<RunId>,
    /// How often core asked which pods there are.
    pub(crate) looks: usize,
    pub(crate) next_commit: u8,
    /// Required checks fail for the next landing.
    pub(crate) fails_checks: bool,
    pub(crate) trouble: Trouble,
    /// Where core stopped already.
    stops: BTreeSet<(Call, Option<RunId>, When)>,
}

#[derive(Clone)]
pub(crate) enum Trouble {
    None,
    /// Core stops the first time that it comes to each call.
    Stops,
    PodsAreDown,
    /// The code host answers nothing from the moment that something lands.
    DownAfterLanding,
    /// From then on, it only says where main is.
    BlindAfterLanding,
    /// A pod that builds ends without a result.
    BuildsBreak,
    /// The pod of this run never starts.
    NeverStarts(RunId),
    /// The first pod cannot be removed at once.
    RemoveFails,
    /// Somebody pauses the product while core looks at a landing that it did not send yet.
    PauseBeforeLanding(PgPool, PersonId, Box<Product>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Call {
    List,
    Main,
    CarryOn,
    Start,
    /// The landing is visible, and main is still where it was.
    Move,
    Remove,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum When {
    Before,
    After,
}

fn down() -> OutsideError {
    OutsideError::Failed(io::Error::other("it is down").into())
}

impl Outside {
    pub(crate) fn new(trouble: Trouble) -> Self {
        Self {
            world: Arc::new(Mutex::new(World {
                main: Commits::from([(repo(), commit(1)), (checks_repo(), commit(2))]),
                pods: BTreeMap::new(),
                code: BTreeMap::new(),
                started: Vec::new(),
                combined: Vec::new(),
                landed: Vec::new(),
                looks: 0,
                next_commit: 200,
                fails_checks: false,
                trouble,
                stops: BTreeSet::new(),
            })),
            stopped: Arc::default(),
            run_limit: NonZeroU32::MAX,
        }
    }

    pub(crate) fn world(&self) -> MutexGuard<'_, World> {
        self.world.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn core(&self, work: &Work, pace: Pace) -> Reconciler<Self, Self> {
        Reconciler::new(
            work.pool.clone(),
            iter::once(work.product.clone()).collect(),
            self.run_limit,
            self.clone(),
            self.clone(),
            pace,
        )
    }

    pub(crate) async fn stopped(&self) {
        self.stopped.notified().await;
    }

    pub(crate) fn number_of_stops(&self) -> usize {
        self.world().stops.len()
    }

    /// Whether the code host did not know this run yet.
    fn send(&self, run: RunId, landing: Option<Landing>) -> bool {
        let mut world = self.world();
        let Entry::Vacant(free) = world.code.entry(run) else {
            return false;
        };
        free.insert((landing, Seen::Running));
        world.started.push(run);
        true
    }

    /// Never returns when core stops here.
    async fn pass(&self, call: Call, run: Option<RunId>, when: When) {
        let stops = {
            let mut world = self.world();
            matches!(world.trouble, Trouble::Stops) && world.stops.insert((call, run, when))
        };
        if stops {
            self.stopped.notify_one();
            pending::<()>().await;
        }
    }

    /// The agents hand in what they are asked for, and people say yes, until every issue
    /// that they can reach is closed.
    pub(crate) async fn live(&self, work: &mut Work, is_done: &'static str) {
        while work.number(is_done).await == 0 {
            let running: Vec<_> = self
                .world()
                .pods
                .iter()
                .filter(|(_, (_, pod))| *pod == PodState::Running)
                .map(|(run, (job, _))| (*run, job.clone()))
                .collect();
            for (run, job) in running {
                let breaks = matches!(self.world().trouble, Trouble::BuildsBreak)
                    && matches!(job, Job::Build { .. });
                let result = work.result(&job);
                // Core may have stopped the run in the meantime.
                let waits = !breaks
                    && matches!(
                        work.hand_in(Caller::Run(run), run, result).await,
                        Err(HandInError::UnknownImage)
                    );
                if waits {
                    // As `geo` does.
                    continue;
                }
                if let Some((_, pod)) = self.world().pods.get_mut(&run) {
                    *pod = PodState::Exited;
                }
            }
            work.say_yes().await;
            sleep(PACE.rest).await;
        }
    }
}

impl World {
    /// The code host goes on by itself with everything that it knows.
    fn work_on_code(&mut self) {
        for (run, (landing, seen)) in &mut self.code {
            if *seen != Seen::Running {
                continue;
            }
            let outcome = if let Some(landing) = landing {
                match self.main.get_mut(&landing.repo) {
                    _ if mem::take(&mut self.fails_checks) => Outcome::Failed,
                    Some(main) if *main == landing.base => {
                        main.clone_from(&landing.head);
                        self.landed.push(*run);
                        Outcome::Passed(Output::Landed(landing.head.clone()))
                    }
                    _ => Outcome::Broken(Cause::Refused),
                }
            } else {
                self.next_commit = self.next_commit.saturating_add(1);
                let part = Part {
                    repo: repo(),
                    commit: commit(self.next_commit),
                };
                Outcome::Passed(Output::Built(vec![part]))
            };
            *seen = Seen::Finished(outcome);
        }
    }

    fn has_sent_a_landing(&self) -> bool {
        self.code.values().any(|(landing, _)| landing.is_some())
    }

    fn is_code_host_down(&self) -> bool {
        matches!(self.trouble, Trouble::DownAfterLanding) && self.has_sent_a_landing()
    }
}

#[async_trait]
impl Pods for Outside {
    async fn list(&self) -> Result<BTreeMap<RunId, PodsOfRun>, OutsideError> {
        self.pass(Call::List, None, When::Before).await;
        let pods = {
            let mut world = self.world();
            world.looks = world.looks.saturating_add(1);
            if matches!(world.trouble, Trouble::PodsAreDown) {
                return Err(down());
            }
            world
                .pods
                .iter()
                .map(|(run, (_, state))| {
                    let image = Some(IMAGE.to_owned());
                    (
                        *run,
                        PodsOfRun {
                            state: *state,
                            image,
                        },
                    )
                })
                .collect()
        };
        self.pass(Call::List, None, When::After).await;
        Ok(pods)
    }

    async fn start(&self, _: &Product, run: &Run) -> Result<(), OutsideError> {
        self.pass(Call::Start, Some(run.id), When::Before).await;
        let is_stuck = matches!(self.world().trouble, Trouble::NeverStarts(id) if id == run.id);
        if is_stuck {
            pending::<()>().await;
        }
        {
            let mut world = self.world();
            if let Entry::Vacant(free) = world.pods.entry(run.id) {
                free.insert((run.job.clone(), PodState::Running));
                world.started.push(run.id);
            }
        }
        self.pass(Call::Start, Some(run.id), When::After).await;
        Ok(())
    }

    async fn remove(&self, run: RunId) -> Result<(), OutsideError> {
        self.pass(Call::Remove, Some(run), When::Before).await;
        {
            let mut world = self.world();
            if matches!(world.trouble, Trouble::RemoveFails) {
                world.trouble = Trouble::None;
                return Err(down());
            }
            world.pods.remove(&run);
        }
        self.pass(Call::Remove, Some(run), When::After).await;
        Ok(())
    }
}

#[async_trait]
impl CodeHost for Outside {
    async fn main_commit(&self, repo: &Repo) -> Result<CommitHash, OutsideError> {
        self.pass(Call::Main, None, When::Before).await;
        let commit = {
            let world = self.world();
            if world.is_code_host_down() {
                return Err(down());
            }
            world.main.get(repo).cloned().ok_or_else(down)?
        };
        self.pass(Call::Main, None, When::After).await;
        Ok(commit)
    }

    async fn carry_on(&self, run: &Run, _now: Moment) -> Result<Option<Progress>, OutsideError> {
        self.pass(Call::CarryOn, Some(run.id), When::Before).await;
        let trouble = self.world().trouble.clone();
        if let Trouble::PauseBeforeLanding(pool, person, product) = trouble
            && run.status == Status::Asked
            && matches!(run.job, Job::Land(_))
        {
            self.world().trouble = Trouble::None;
            let decisions: Decisions = service(&pool, Caller::Web(person));
            decisions
                .pause(&product.name, &reason("Wait"))
                .await
                .unwrap();
        }
        let seen = {
            let mut world = self.world();
            let is_blind = matches!(world.trouble, Trouble::BlindAfterLanding);
            if world.is_code_host_down() || is_blind && world.has_sent_a_landing() {
                return Err(down());
            }
            let seen = world.code.get(&run.id).map(|(_, seen)| seen.clone());
            world.work_on_code();
            seen
        };
        self.pass(Call::CarryOn, Some(run.id), When::After).await;
        Ok(seen.map(|seen| Progress {
            summary: (seen == Seen::Finished(Outcome::Failed)).then(|| "test".to_owned()),
            seen,
        }))
    }

    async fn combine(
        &self,
        run: RunId,
        edits: &[Edit],
        base: &Commits,
    ) -> Result<(), OutsideError> {
        self.pass(Call::Start, Some(run), When::Before).await;
        if self.send(run, None) {
            let combined = (edits.to_vec(), base.clone());
            self.world().combined.push(combined);
        }
        self.pass(Call::Start, Some(run), When::After).await;
        Ok(())
    }

    async fn start_landing(&self, run: RunId, landing: &Landing) -> Result<(), OutsideError> {
        self.pass(Call::Start, Some(run), When::Before).await;
        if self.send(run, Some(landing.clone())) {
            self.pass(Call::Move, Some(run), When::Before).await;
            self.world().work_on_code();
        }
        self.pass(Call::Start, Some(run), When::After).await;
        Ok(())
    }
}
