//! One issue on its way, with pods and a code host that do what they are asked.

use std::collections::{BTreeMap, BTreeSet};

use api::{
    changes::Covered,
    checks::FilePath,
    commits::{BuiltPart, CommitHash as WireCommit},
    decisions::NewQuestion,
    goals::{Criterion, GoalText, Horizon},
    issues::Issue,
    repos::RepoName,
    runs::{
        CheckKind, CheckResult, Fate, HandIn, PlantedMistake, RunResult, TriedCheck, Verdict,
        WrittenCheck,
    },
};
use kernel::{
    actors::Caller,
    approvals::Version,
    commits::CommitHash,
    ids::{DecisionId, DocumentId, PersonId, RunId},
    products::ProductName,
    reasons::Reason,
    repos::{Commits, Part, Repo},
    runs::{Job, Moment, Outcome, Output, Place},
    steps::{Seen, Step},
};
use serde_json::json;
use server::{
    context::Context,
    decisions::{Choice, Decisions, NewAnswer, RunQuestion},
    documents::{Documents, SaveError, VersionNumber},
    goals::{Goals, InvalidRevision, Words},
    numbers::{GoalNumber, IssueNumber},
    people::Login,
    products::Product,
    runs::{HandInError, HandedIn, Runs},
    setups::{
        self, Agent, Agents, HiddenChecks, NamedAgent, OwnerName, Program, Proof,
        RepoName as SavedRepo, Settings, Setup,
    },
    steps::{Sight, StepError, take},
};
use sqlx::{PgPool, types::Uuid};
use time::OffsetDateTime;

use crate::client::{ada, key, post};

pub(crate) const REPO: &str = "ada/poggle";

pub(crate) struct Work {
    pub(crate) pool: PgPool,
    pub(crate) product: Product,
    pub(crate) ada: PersonId,
    pub(crate) goal: GoalNumber,
    pub(crate) issue: IssueNumber,
    pub(crate) now: Moment,
    pub(crate) main: Commits,
    pub(crate) seen: BTreeMap<RunId, Seen>,
    pub(crate) summaries: BTreeMap<RunId, String>,
    /// The jobs of the runs that were launched.
    pub(crate) jobs: BTreeMap<RunId, Job>,
    pub(crate) last: Option<Job>,
    pub(crate) next_commit: u8,
    /// The change and its checks, for a test that needs them as real commits.
    pub(crate) real: Option<Real>,
    pub(crate) written: Vec<(&'static str, CheckKind)>,
}

#[derive(Clone)]
pub(crate) struct Real {
    /// The parts that land before the head.
    pub(crate) earlier: Vec<CommitHash>,
    pub(crate) head: CommitHash,
    pub(crate) checks: CommitHash,
}

pub(crate) fn repo() -> Repo {
    Repo::parse(REPO).unwrap()
}

pub(crate) fn checks_repo() -> Repo {
    Repo::parse("ada/poggle-checks").unwrap()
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

pub(crate) fn failed_checks() -> RunResult {
    RunResult::Checked {
        results: vec![CheckResult {
            name: "SECRET name".to_owned(),
            verdict: Verdict::Failed,
        }],
        map: Vec::new(),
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
    built_at(&commit(number))
}

pub(crate) fn built_at(commit: &CommitHash) -> RunResult {
    RunResult::Built {
        code: vec![part(&repo(), commit, None)],
    }
}

pub(crate) fn part(repo: &Repo, commit: &CommitHash, title: Option<&str>) -> BuiltPart {
    BuiltPart {
        repo: RepoName(repo.as_str().to_owned()),
        commit: WireCommit(commit.as_str().to_owned()),
        title: title.map(ToOwned::to_owned),
    }
}

pub(crate) fn planned() -> RunResult {
    RunResult::Planned {
        covers: covers(),
        repos: vec![RepoName(REPO.to_owned())],
        map_change: Vec::new(),
        blocked_by: Vec::new(),
    }
}

pub(crate) fn covers() -> Vec<Covered> {
    vec![Covered::Criterion {
        id: "folds".to_owned(),
        revision: 1,
    }]
}

pub(crate) fn reason(text: &str) -> Reason {
    Reason::parse(text).unwrap()
}

fn program() -> Program {
    Program {
        build: "make".to_owned(),
        path: FilePath::try_from("out/poggle".to_owned()).unwrap(),
    }
}

pub(crate) fn hidden_checks() -> HiddenChecks {
    HiddenChecks {
        checks_repo: SavedRepo(checks_repo()),
        program: program(),
    }
}

/// The first one of the product.
pub(crate) fn setup() -> Setup {
    let agent = |model: &str| NamedAgent {
        name: format!("the-{model}"),
        agent: Agent {
            harness: "claude-code".to_owned(),
            provider: "anthropic".to_owned(),
            model: model.to_owned(),
            effort: None,
        },
    };
    let agents = Agents {
        planner: agent("claude-planner"),
        checker: Some(agent("claude-checker")),
        builder: agent("claude-builder"),
        reviewer: agent("claude-reviewer"),
    };
    Setup {
        workflow: "standard".to_owned(),
        agents,
        settings: Settings {
            owner: OwnerName(Login::parse("ada").unwrap()),
            repos: vec![SavedRepo(repo())],
            proof: Proof::HiddenChecks(hidden_checks()),
            image: "poggle".to_owned(),
            live_address: Some("http://localhost".to_owned()),
        },
    }
}

/// Its changes are proven by the checks of its own repo.
pub(crate) fn repo_checks_setup() -> Setup {
    let mut setup = setup();
    setup.agents.checker = None;
    setup.settings.proof = Proof::RepoChecks;
    setup
}

/// A service for this caller, without a request.
pub(crate) fn service<T: From<Context>>(pool: &PgPool, caller: Caller) -> T {
    Context::new(pool.clone(), caller).into()
}

pub(crate) fn asking(question: &str) -> NewQuestion {
    NewQuestion {
        question: question.to_owned(),
        suggestions: vec!["Both".to_owned(), "Only sums".to_owned()],
    }
}

impl Work {
    pub(crate) async fn new(pool: PgPool) -> Self {
        Self::set_up(pool, &setup()).await
    }

    pub(crate) async fn with_repo_checks(pool: PgPool) -> Self {
        Self::set_up(pool, &repo_checks_setup()).await
    }

    async fn set_up(pool: PgPool, setup: &Setup) -> Self {
        let ada = ada(&pool).await;
        let product = ProductName::parse("poggle").unwrap();
        let words = Words::parse(goal_text()).unwrap();
        let goals: Goals = service(&pool, Caller::Web(ada));
        let goal = goals.create(&product, &words).await.unwrap();
        let now = u64::try_from(OffsetDateTime::now_utc().unix_timestamp()).unwrap();
        let mut work = Self {
            product: Product {
                name: product,
                owner: ada,
                repos: vec![repo()],
                hidden_checks: setup.settings.proof.clone().hidden_checks(),
                image: "poggle".to_owned(),
                live_address: Some("http://localhost".to_owned()),
            },
            pool,
            ada,
            goal: goal.number,
            issue: IssueNumber::new(0),
            now: Moment(now),
            main: Commits::from([(repo(), commit(1)), (checks_repo(), commit(2))]),
            seen: BTreeMap::new(),
            summaries: BTreeMap::new(),
            jobs: BTreeMap::new(),
            last: None,
            next_commit: 100,
            real: None,
            written: vec![("folds", CheckKind::New)],
        };
        work.save_setup(setup).await;
        work.issue = work.another_issue().await;
        work
    }

    /// As core does when it starts.
    pub(crate) async fn save_setup(&self, setup: &Setup) -> i32 {
        let saved = setups::save(&self.pool, &self.product.name, setup).await;
        saved.unwrap().get()
    }

    /// Saves one with another model for the builder.
    pub(crate) async fn change_builder(&self, model: &str) -> i32 {
        let mut setup = setup();
        model.clone_into(&mut setup.agents.builder.agent.model);
        self.save_setup(&setup).await
    }

    pub(crate) async fn another_issue(&self) -> IssueNumber {
        self.create_issue("poggle", Some(self.goal)).await
    }

    pub(crate) async fn issue_of(&self, product: &str) -> IssueNumber {
        self.create_issue(product, None).await
    }

    async fn create_issue(&self, product: &str, goal: Option<GoalNumber>) -> IssueNumber {
        let goal = goal.map(GoalNumber::get);
        let body = json!({"product": product, "title": "Fold constants", "goal": goal});
        let (_, issue): (_, Issue) = post(&self.pool, "/api/issues", &body).await;
        IssueNumber::new(issue.number)
    }

    /// What keeps the words of the goal.
    pub(crate) async fn document(&self) -> DocumentId {
        let id: Uuid = sqlx::query_scalar("select id from goal where number = $1")
            .bind(self.goal.get())
            .fetch_one(&self.pool)
            .await
            .unwrap();
        DocumentId::new(id.as_u128())
    }

    pub(crate) async fn description(&self) -> DocumentId {
        let id: Uuid = sqlx::query_scalar("select id from issue where number = $1")
            .bind(self.issue.get())
            .fetch_one(&self.pool)
            .await
            .unwrap();
        DocumentId::new(id.as_u128())
    }

    pub(crate) async fn save_goal(
        &self,
        caller: Caller,
        read: VersionNumber,
        words: &Words,
    ) -> Result<VersionNumber, SaveError<InvalidRevision>> {
        let documents: Documents = service(&self.pool, caller);
        documents.save(self.document().await, read, words).await
    }

    /// What ada does on the web page, after they read the version `read`.
    pub(crate) async fn edit_goal(&self, read: VersionNumber, text: GoalText) -> VersionNumber {
        let words = Words::parse(text).unwrap();
        let saved = self.save_goal(Caller::Web(self.ada), read, &words).await;
        saved.unwrap()
    }

    /// Makes this person the owner of the issue.
    pub(crate) async fn give_to(&self, person: PersonId) {
        sqlx::query("update issue set owner_id = $1 where number = $2")
            .bind(key(person))
            .bind(self.issue.get())
            .execute(&self.pool)
            .await
            .unwrap();
    }

    pub(crate) fn sight(&self) -> Sight {
        Sight {
            now: self.now,
            main: self.main.clone(),
            seen: self.seen.clone(),
            summaries: self.summaries.clone(),
            has_room: true,
        }
    }

    pub(crate) async fn take(&self) -> Result<Step, StepError> {
        take(&self.pool, &self.product, self.issue, self.sight()).await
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
            Step::Launch(launch) => {
                let run = launch.run();
                self.jobs.insert(run, self.last.clone().unwrap());
                self.seen.insert(run, Seen::Running);
            }
            Step::Remove(run) => {
                self.seen.remove(run);
            }
            Step::Ask(_) => self.say_yes().await,
            Step::Wait => self.finish_outside().await,
            Step::MarkStarted(run) => {
                sqlx::query("update run set image = 'sha256:1' where id = $1 and place = 'pod'")
                    .bind(Uuid::from_u128(run.get()))
                    .execute(&self.pool)
                    .await
                    .unwrap();
            }
            Step::End(..) | Step::GiveTo(_) | Step::Advance(_) | Step::Back { .. } => {}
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

    /// Stops when core asked something that nobody answered yet.
    pub(crate) async fn until_asked(&mut self) {
        loop {
            let step = self.take().await.unwrap();
            if matches!(step, Step::Ask(_)) {
                break;
            }
            self.follow(&step).await;
        }
    }

    /// Lets the owner approve the goal, before anything starts.
    pub(crate) async fn approve_goal(&mut self) {
        self.run_until(|step| matches!(step, Step::Ask(_))).await;
    }

    /// Loses the plan so often that core asks its owner for help.
    pub(crate) async fn until_help_is_asked(&mut self) {
        for _ in 0..3_u8 {
            let run = self.until_running(|job| *job == Job::Plan).await;
            self.seen.remove(&run);
        }
        self.until_asked().await;
    }

    /// Lets this job break off so often that core asks for help.
    pub(crate) async fn until_broken_off(&mut self, wanted: impl Fn(&Job) -> bool + Send + Sync) {
        for _ in 0..3_u8 {
            let run = self.until_running(&wanted).await;
            self.hand_in(Caller::Run(run), run, RunResult::BrokeOff)
                .await
                .unwrap();
        }
        self.until_asked().await;
    }

    /// The run of the first job like this, which needs no pod.
    pub(crate) async fn until_launched(
        &mut self,
        wanted: impl Fn(&Job) -> bool + Send + Sync,
    ) -> RunId {
        self.run_until(|step| matches!(step, Step::Start(job) if wanted(job)))
            .await;
        self.run_until(|step| matches!(step, Step::Launch(_))).await;
        *self.jobs.last_key_value().unwrap().0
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

    /// Lets required checks of the repo stop the landing of the change.
    pub(crate) async fn fail_landing(&mut self, checks: &str) {
        let run = self.until_running(|job| matches!(job, Job::Land(_))).await;
        self.seen.insert(run, Seen::Finished(Outcome::Failed));
        self.summaries.insert(run, checks.to_owned());
        self.run_until(|step| matches!(step, Step::End(..))).await;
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
        // As if each build already were one commit.
        let squashed = if let RunResult::Built { code } = &result {
            let part = |one: &BuiltPart| Part {
                repo: Repo::parse(&one.repo.0).unwrap(),
                commit: CommitHash::parse(&one.commit.0).unwrap(),
            };
            Some(code.iter().map(part).collect())
        } else {
            None
        };
        let handed_in = HandedIn::parse(handed_in(result)).unwrap();
        let runs: Runs = service(&self.pool, caller);
        runs.hand_in(&self.product, run, &handed_in, squashed, self.now)
            .await
    }

    pub(crate) async fn ask(
        &self,
        caller: Caller,
        run: RunId,
        question: &str,
    ) -> Result<(), HandInError> {
        let question = RunQuestion::try_from(asking(question)).unwrap();
        let runs: Runs = service(&self.pool, caller);
        let product = &self.product.name;
        runs.ask(product, run, &question, self.now).await
    }

    /// The open questions, each with an answer that chooses its first option.
    pub(crate) async fn open_decisions(&self) -> Vec<(DecisionId, NewAnswer)> {
        let rows: Vec<(Uuid, String, String)> = sqlx::query_as(
            "select id, version, coalesce(input -> 'options', input -> 'suggestions') ->> 0
            from decision where answer is null order by id",
        )
        .fetch_all(&self.pool)
        .await
        .unwrap();
        rows.into_iter()
            .map(|(id, version, option)| {
                let answer = NewAnswer {
                    version: Version::new(version),
                    choice: Choice::parse(&option).unwrap(),
                    reason: Some(reason("Good")),
                };
                (DecisionId::new(id.as_u128()), answer)
            })
            .collect()
    }

    pub(crate) async fn answer(&self, option: &str, why: &str) {
        let decisions: Decisions = service(&self.pool, Caller::Web(self.ada));
        for (id, mut answer) in self.open_decisions().await {
            answer.choice = Choice::parse(option).unwrap();
            answer.reason = Some(reason(why));
            decisions.answer(id, &answer).await.unwrap();
        }
    }

    pub(crate) async fn say_yes(&self) {
        let decisions: Decisions = service(&self.pool, Caller::Web(self.ada));
        for (id, answer) in self.open_decisions().await {
            decisions.answer(id, &answer).await.unwrap();
        }
    }

    pub(crate) async fn number(&self, sql: &'static str) -> i64 {
        sqlx::query_scalar(sql).fetch_one(&self.pool).await.unwrap()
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
            let parts = self.parts().into_iter().map(|commit| Part {
                repo: repo(),
                commit,
            });
            Output::Built(parts.collect())
        }
    }

    fn parts(&mut self) -> Vec<CommitHash> {
        let Some(Real { earlier, head, .. }) = self.real.clone() else {
            return vec![commit(self.new_commit())];
        };
        earlier.into_iter().chain([head]).collect()
    }

    fn checks(&mut self) -> CommitHash {
        let real = self.real.as_ref().map(|real| real.checks.clone());
        real.unwrap_or_else(|| commit(self.new_commit()))
    }

    pub(crate) const fn new_commit(&mut self) -> u8 {
        self.next_commit = self.next_commit.saturating_add(1);
        self.next_commit
    }

    pub(crate) fn result(&mut self, job: &Job) -> RunResult {
        let name = || "folds".to_owned();
        match job {
            Job::Plan => planned(),
            Job::WriteChecks { .. } => RunResult::ChecksWritten {
                commit: WireCommit(self.checks().as_str().to_owned()),
                checks: self
                    .written
                    .iter()
                    .map(|(check, kind)| WrittenCheck {
                        name: (*check).to_owned(),
                        proves: covers(),
                        kind: *kind,
                    })
                    .collect(),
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
            Job::Build { .. } => RunResult::Built {
                code: self
                    .parts()
                    .iter()
                    .map(|commit| part(&repo(), commit, None))
                    .collect(),
            },
            Job::Check { .. } => RunResult::Checked {
                results: vec![CheckResult {
                    name: name(),
                    verdict: Verdict::Passed,
                }],
                map: Vec::new(),
            },
            Job::Compare { .. } => RunResult::Compared { map: Vec::new() },
            Job::Review { .. } | Job::Combine { .. } | Job::Land(_) | Job::LiveCheck => {
                RunResult::Passed
            }
        }
    }
}
