//! One issue on its way, with pods and a code host that do what they are asked.

use std::collections::{BTreeMap, BTreeSet};

use api::{
    changes::Covered,
    commits::{CommitHash as WireCommit, RepoCommit},
    decisions::NewAnswer,
    goals::{Criterion, GoalText, Horizon, NewGoal},
    issues::Issue,
    products::ProductName as WireProduct,
    repos::RepoName,
    runs::{
        CheckKind, CheckResult, Fate, HandIn, PlantedMistake, RunResult, TriedCheck, Verdict,
        WrittenCheck,
    },
};
use kernel::{
    actors::Caller,
    commits::CommitHash,
    ids::{DecisionId, PersonId, RunId},
    products::ProductName,
    repos::{Commits, Repo},
    runs::{Job, Moment, Outcome, Output, Place},
    steps::{Seen, Step},
};
use serde_json::json;
use server::{
    decisions, goals, people,
    products::Product,
    runs::{HandInError, hand_in},
    steps::{Sight, StepError, take},
};
use sqlx::{PgPool, types::Uuid};
use time::OffsetDateTime;

use crate::client::{ada, post};

pub(crate) const REPO: &str = "ada/poggle";
/// Seconds that each run gets.
pub(crate) const LIMIT: u64 = 3600;

pub(crate) struct Work {
    pub(crate) pool: PgPool,
    pub(crate) product: Product,
    pub(crate) ada: PersonId,
    pub(crate) goal: i32,
    pub(crate) issue: i32,
    pub(crate) now: Moment,
    pub(crate) main: Commits,
    pub(crate) seen: BTreeMap<RunId, Seen>,
    /// The jobs of the runs that were launched.
    pub(crate) jobs: BTreeMap<RunId, Job>,
    pub(crate) last: Option<Job>,
    pub(crate) next_commit: u8,
}

pub(crate) fn repo() -> Repo {
    Repo::parse(REPO).unwrap()
}

pub(crate) fn commit(number: u8) -> CommitHash {
    CommitHash::parse(&format!("{number:040x}")).unwrap()
}

pub(crate) fn criterion(revision: u32, text: &str) -> Criterion {
    Criterion {
        id: "folds".to_owned(),
        revision,
        text: text.to_owned(),
        check: "Run it".to_owned(),
    }
}

pub(crate) fn goal_text() -> GoalText {
    GoalText {
        outcome: "Constants are folded".to_owned(),
        why: "Speed".to_owned(),
        horizon: Horizon::Now,
        interface: "poggle build".to_owned(),
        criteria: vec![criterion(1, "It folds")],
    }
}

pub(crate) fn handed_in(result: RunResult) -> HandIn {
    HandIn {
        result,
        summary: "Done".to_owned(),
        model_answered: Some("some-model".to_owned()),
        cost_micro_usd: Some(12),
    }
}

pub(crate) fn built(number: u8) -> RunResult {
    RunResult::Built {
        code: vec![RepoCommit {
            repo: RepoName(REPO.to_owned()),
            commit: WireCommit(commit(number).as_str().to_owned()),
        }],
    }
}

pub(crate) fn covers() -> Vec<Covered> {
    vec![Covered::Criterion {
        id: "folds".to_owned(),
        revision: 1,
    }]
}

pub(crate) async fn enroll(pool: &PgPool, login: &str) -> PersonId {
    people::enroll(pool, login).await.unwrap()
}

impl Work {
    pub(crate) async fn new(pool: PgPool) -> Self {
        let ada = ada(&pool).await;
        let new = NewGoal {
            product: WireProduct("poggle".to_owned()),
            text: goal_text(),
        };
        let goal = goals::create(&pool, Caller::Web(ada), &new).await.unwrap();
        let now = u64::try_from(OffsetDateTime::now_utc().unix_timestamp()).unwrap();
        let mut work = Self {
            product: Product {
                name: ProductName::parse("poggle").unwrap(),
                owner: ada,
                repos: vec![repo()],
                checks_repo: Repo::parse("ada/poggle-checks").unwrap(),
                live_address: Some("http://localhost".to_owned()),
            },
            pool,
            ada,
            goal: goal.number,
            issue: 0,
            now: Moment(now),
            main: Commits::from([(repo(), commit(1))]),
            seen: BTreeMap::new(),
            jobs: BTreeMap::new(),
            last: None,
            next_commit: 100,
        };
        work.issue = work.another_issue().await;
        work
    }

    pub(crate) async fn another_issue(&self) -> i32 {
        let body = json!({"product": "poggle", "title": "Fold constants"});
        let (_, issue): (_, Issue) = post(&self.pool, "/api/issues", &body).await;
        issue.number
    }

    pub(crate) fn sight(&self) -> Sight {
        Sight {
            now: self.now,
            main: self.main.clone(),
            seen: self.seen.clone(),
        }
    }

    pub(crate) async fn take(&self) -> Result<Step, StepError> {
        take(&self.pool, &self.product, self.issue, self.sight(), LIMIT).await
    }

    /// Takes a step, and does outside what it asks for.
    pub(crate) async fn step(&mut self) -> Step {
        let step = self.take().await.unwrap();
        self.follow(&step).await;
        step
    }

    pub(crate) async fn follow(&mut self, step: &Step) {
        match step {
            Step::Start(job) => self.last = Some(job.clone()),
            Step::Launch(run) => {
                self.jobs.insert(*run, self.last.clone().unwrap());
                self.seen.insert(*run, Seen::Running);
            }
            Step::Remove(run) => {
                self.seen.remove(run);
            }
            Step::Ask(_) => self.say_yes().await,
            Step::Wait => self.finish_outside().await,
            Step::MarkStarted(_) | Step::End(..) | Step::Advance(_) | Step::Back { .. } => {}
        }
    }

    /// Goes on until this step was taken.
    #[expect(clippy::panic, reason = "an issue that gets nowhere fails the test")]
    pub(crate) async fn run_until(&mut self, wanted: impl Fn(&Step) -> bool + Send + Sync) -> Step {
        for _ in 0..200_u8 {
            let step = self.step().await;
            if wanted(&step) {
                return step;
            }
        }
        panic!("the issue got nowhere");
    }

    /// The run of the first job like this, once its pod runs.
    pub(crate) async fn until_running(
        &mut self,
        wanted: impl Fn(&Job) -> bool + Send + Sync,
    ) -> RunId {
        self.run_until(|step| matches!(step, Step::Start(job) if wanted(job)))
            .await;
        self.run_until(|step| matches!(step, Step::MarkStarted(_)))
            .await;
        *self.jobs.last_key_value().unwrap().0
    }

    /// Stops when the issue waits for a build, which nobody claimed yet.
    pub(crate) async fn until_claimable(&mut self) {
        sqlx::query("update issue set builder = 'claim'")
            .execute(&self.pool)
            .await
            .unwrap();
        self.run_until(|step| matches!(step, Step::Advance(_)))
            .await;
        while self.step().await != Step::Wait {}
    }

    pub(crate) async fn hand_in(
        &self,
        caller: Caller,
        run: RunId,
        result: RunResult,
    ) -> Result<(), HandInError> {
        let handed_in = handed_in(result);
        hand_in(&self.pool, &self.product, caller, run, &handed_in, self.now).await
    }

    pub(crate) async fn open_decisions(&self) -> Vec<(DecisionId, String, String)> {
        let rows: Vec<(Uuid, String, String)> = sqlx::query_as(
            "select id, version, options ->> 0 from decision where answer is null order by id",
        )
        .fetch_all(&self.pool)
        .await
        .unwrap();
        rows.into_iter()
            .map(|(id, version, option)| (DecisionId::new(id.as_u128()), version, option))
            .collect()
    }

    pub(crate) async fn say_yes(&self) {
        for (id, version, option) in self.open_decisions().await {
            let answer = NewAnswer {
                version,
                option,
                reason: "Good".to_owned(),
            };
            decisions::answer(&self.pool, Caller::Web(self.ada), id, &answer)
                .await
                .unwrap();
        }
    }

    pub(crate) async fn number(&self, sql: &'static str) -> i64 {
        sqlx::query_scalar(sql).fetch_one(&self.pool).await.unwrap()
    }

    pub(crate) fn planned(&self) -> RunResult {
        RunResult::Planned {
            goal: Some(self.goal),
            covers: covers(),
            repos: vec![RepoName(REPO.to_owned())],
            map_change: Vec::new(),
            blocked_by: Vec::new(),
        }
    }

    async fn finish_outside(&mut self) {
        let running: BTreeSet<RunId> = self
            .seen
            .iter()
            .filter(|(_, seen)| **seen == Seen::Running)
            .map(|(run, _)| *run)
            .collect();
        for run in running {
            let job = self.jobs.get(&run).cloned().unwrap();
            if job.place() == Place::Core {
                let outcome = Outcome::Passed(self.move_commits(&job));
                self.seen.insert(run, Seen::Finished(outcome));
            } else {
                let result = self.result(&job);
                self.hand_in(Caller::Run(run), run, result).await.unwrap();
            }
        }
    }

    fn move_commits(&mut self, job: &Job) -> Output {
        if let Job::Land(landing) = job {
            self.main.insert(landing.repo.clone(), landing.head.clone());
            Output::Landed(landing.head.clone())
        } else {
            Output::Built(Commits::from([(repo(), commit(self.new_commit()))]))
        }
    }

    const fn new_commit(&mut self) -> u8 {
        self.next_commit = self.next_commit.saturating_add(1);
        self.next_commit
    }

    fn result(&mut self, job: &Job) -> RunResult {
        let name = || "folds".to_owned();
        match job {
            Job::Plan => self.planned(),
            Job::WriteChecks { .. } => RunResult::ChecksWritten {
                commit: WireCommit(commit(self.new_commit()).as_str().to_owned()),
                checks: vec![WrittenCheck {
                    name: name(),
                    proves: covers(),
                    kind: CheckKind::New,
                }],
            },
            Job::TryChecks { .. } => RunResult::Tried {
                checks: vec![TriedCheck {
                    name: name(),
                    on_main: Verdict::Failed,
                    on_stub: Verdict::Failed,
                }],
                mistakes: vec![PlantedMistake {
                    name: "no folding".to_owned(),
                    fate: Fate::CaughtBy { check: name() },
                }],
            },
            Job::Build { .. } => built(self.new_commit()),
            Job::Check { .. } => RunResult::Checked {
                results: vec![CheckResult {
                    name: name(),
                    verdict: Verdict::Passed,
                }],
                map: Vec::new(),
            },
            Job::TryAccess
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Combine { .. }
            | Job::Land(_)
            | Job::LiveCheck => RunResult::Passed,
        }
    }
}
