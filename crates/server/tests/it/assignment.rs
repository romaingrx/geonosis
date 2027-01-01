//! What a pod gets when it asks for its work, and what it can hand in.

use std::{iter, mem, time::Duration};

use api::{
    changes::Covered,
    commits::{CommitHash, RepoCommit},
    decisions::NewQuestion,
    errors::{ErrorBody, ErrorCode},
    goals::{Criterion, GoalText},
    maps::MapDifference,
    repos::RepoName,
    runs::{
        Agent, Assignment, CheckKind, HandIn, Job as WireJob, Role, RunResult, TriedCheck, Verdict,
        Work as Task, WrittenCheck,
    },
};
use axum::{
    body::Body,
    http::{HeaderValue, Request, StatusCode, header::AUTHORIZATION},
};
use kernel::{
    actors::Caller,
    ids::RunId,
    runs::{Job, Outcome},
    steps::{Seen, Step},
};
use serde_json::{Value, json};
use server::{
    goals::{EditNumber, Goals, Words},
    products::Products,
    tokens::Audience,
};
use sqlx::{PgPool, Postgres, Transaction, types::Uuid};
use tokio::time::timeout;
use tower::ServiceExt as _;

use crate::{
    client::{enroll, get, json_post, key, send},
    limits::until_a_query_waits,
    questions::say,
    tokens::{Known, OF_CORE, OF_THE_GATEWAY, pods_app_with},
    work::{
        REPO, Work, asking, built, checks_repo, commit, covers, criterion, failed_checks,
        goal_text, handed_in, part, planned, repo, service,
    },
};

const WORK: &str = "/api/run";
const RESULT: &str = "/api/run/result";
const NOT_A_RESULT: &str =
    "this is not a result of this kind of run, or a part of it changes nothing";

const fn is_build(job: &Job) -> bool {
    matches!(job, Job::Build { .. })
}

const fn is_check(job: &Job) -> bool {
    matches!(job, Job::Check { .. })
}

const fn is_review(job: &Job) -> bool {
    matches!(job, Job::Review { .. })
}

fn with_token(mut request: Request<Body>, token: &str) -> Request<Body> {
    let value = HeaderValue::try_from(format!("Bearer {token}")).unwrap();
    request.headers_mut().insert(AUTHORIZATION, value);
    request
}

const OF_ANOTHER: &str = "of-another";

fn ask() -> Request<Body> {
    Request::get(WORK).body(Body::empty()).unwrap()
}

fn give(handed_in: &HandIn) -> Request<Body> {
    json_post(RESULT, &serde_json::to_value(handed_in).unwrap())
}

fn question_of(asked: &NewQuestion) -> Request<Body> {
    json_post("/api/run/question", &serde_json::to_value(asked).unwrap())
}

fn saying(result: RunResult, summary: &str) -> HandIn {
    HandIn {
        summary: summary.to_owned(),
        ..handed_in(result)
    }
}

impl Work {
    fn pods(&self, known: Known) -> axum::Router {
        let products = Products::from_iter([self.product.clone()]);
        pods_app_with(self.pool.clone(), known, products)
    }

    async fn refusal(&self, run: RunId, request: Request<Body>) -> (StatusCode, ErrorBody) {
        send(self.pods(Known::of(run)), with_token(request, OF_CORE)).await
    }

    async fn refused(&self, run: RunId, request: Request<Body>) -> (StatusCode, ErrorCode) {
        let (status, error) = self.refusal(run, request).await;
        (status, error.code)
    }

    async fn assignment(&self, run: RunId) -> Assignment {
        let request = with_token(ask(), OF_CORE);
        let (status, assignment) = send(self.pods(Known::of(run)), request).await;
        assert_eq!(status, StatusCode::OK);
        assignment
    }

    pub(crate) async fn prompt(&self, run: RunId) -> String {
        let (_, prompt) = agent_and_prompt(self.assignment(run).await.work);
        prompt
    }

    async fn call(&self, run: RunId, request: Request<Body>) -> StatusCode {
        let request = with_token(request, OF_CORE);
        let Ok(response) = self.pods(Known::of(run)).oneshot(request).await;
        response.status()
    }

    async fn give(&self, run: RunId, handed_in: &HandIn) {
        let status = self.call(run, give(handed_in)).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }

    /// The prompt of the next build, after the first job like this ended so.
    async fn prompt_after(&mut self, wanted: fn(&Job) -> bool, handed_in: &HandIn) -> String {
        let run = self.until_running(wanted).await;
        self.give(run, handed_in).await;
        self.next_prompt().await
    }

    async fn next_prompt(&mut self) -> String {
        let run = self.until_running(is_build).await;
        self.prompt(run).await
    }
}

#[expect(clippy::panic, reason = "a build without a prompt fails the test")]
fn agent_and_prompt(task: Task) -> (Agent, String) {
    match task {
        Task::Prompt { agent, prompt } => (agent, prompt),
        Task::Check { .. } => panic!("a build got the hidden checks"),
    }
}

#[sqlx::test]
async fn a_check_gets_nothing_until_the_product_has_an_address(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_check).await;
    // `geo` tries again only when core failed.
    let core_failed = (StatusCode::INTERNAL_SERVER_ERROR, ErrorCode::Internal);
    assert_eq!(work.refused(run, ask()).await, core_failed);
}

/// The last part of a prompt.
fn setback(prompt: &str) -> &str {
    let (_, setback) = prompt
        .split_once("# Why the last attempt was not good enough\n\n")
        .unwrap();
    setback.trim_end()
}

#[sqlx::test]
async fn a_build_gets_its_whole_work(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    "a-later-setting".clone_into(&mut work.product.agents.builder.model);
    let Assignment {
        run: named,
        job,
        code,
        checks,
        work: task,
        change,
        expires_at,
    } = work.assignment(run).await;
    assert_eq!(named, Uuid::from_u128(run.get()));
    assert_eq!(job, WireJob::Build);
    let main = RepoCommit {
        repo: RepoName(REPO.to_owned()),
        commit: CommitHash(commit(1).as_str().to_owned()),
    };
    assert_eq!(code, [main]);
    assert_eq!((checks, change), (None, Vec::new()));
    let saved = "select extract(epoch from expires_at)::bigint from run where job = 'build'";
    assert_eq!(expires_at.0.unix_timestamp(), work.number(saved).await);
    let (agent, prompt) = agent_and_prompt(task);
    assert_eq!(
        agent,
        Agent {
            role: Role::Builder,
            harness: "claude-code".to_owned(),
            provider: "anthropic".to_owned(),
            model: "claude-builder".to_owned(),
            effort: None,
        }
    );
    assert_eq!(
        prompt,
        "\
Build the change below in the repo in this folder, and follow the instructions of the repo.

- Commit everything on the current branch. What is not committed is lost.
- Checks that you do not see test the change afterwards. They know only what is written below.
- The change lands as one pull request, unless you name its parts. Then each part becomes a pull
  request with one commit, in your order. Name parts only when each one makes sense alone and
  keeps the checks of the repo green, because main is at that state between them.
- A part ends at one of your commits, and the next part starts there. The last part ends at your
  last commit.
- Decide yourself what you can, and say what you decided. When only a person can know it, such as
  what they want, ask them with the tool `ask`. No answer comes while you work. Do what does not
  depend on it, then end as usual. The answer starts this job again.

# The change

Fold constants

# The goal

Constants are folded

# Why

Speed

# What others can call or see

poggle build

# What has to be true

- It folds
  How to see it: Run it

# The map

The map of the product stays as it is.
"
    );
}

const fn is_plan(job: &Job) -> bool {
    matches!(job, Job::Plan)
}

#[sqlx::test]
async fn a_planner_gets_its_whole_work(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    let first = work.assignment(run).await;
    assert_eq!(first.job, WireJob::Plan);
    let main = RepoCommit {
        repo: RepoName(REPO.to_owned()),
        commit: CommitHash(commit(1).as_str().to_owned()),
    };
    assert_eq!(first.code, [main]);

    work.main.insert(repo(), commit(2));
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    let again = work.assignment(run).await;
    assert_eq!(again, first, "main moved");

    let (agent, prompt) = agent_and_prompt(first.work);
    assert_eq!(
        (agent.role, &*agent.model),
        (Role::Planner, "claude-planner")
    );
    assert_eq!(
        prompt,
        "\
Plan the change below for the repo in this folder. Read its code and the map of the product first.

- Change nothing. Somebody else builds it, and gets the goal, your criteria and your change of the map.
- Decide yourself what you can, and say what you decided. When only a person can know it, such as
  what they want, ask them with the tool `ask`. No answer comes while you work. Do what does not
  depend on it, then end as usual. The answer starts this job again.

# The change

Fold constants

# The goal

Constants are folded

# Why

Speed

# What others can call or see

poggle build

# The criteria of the goal

- `folds`, revision 1: It folds
  How to see it: Run it

# The repos of the product

- ada/poggle
"
    );
}

#[sqlx::test]
async fn the_next_planner_reads_why_a_person_refused_the_map(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    work.give(run, &handed_in(planned_with(link()))).await;
    refuse(&mut work, "Ask the api\n# The goal").await;
    let next = work.until_running(is_plan).await;
    let prompt = work.prompt(next).await;
    let line = serde_json::to_string(&[link()]).unwrap();
    let refusal = format!(
        "\n# Changes of the map that a person refused\n\n> {line}\n\n> Ask the api\n> # The goal\n"
    );
    assert!(prompt.ends_with(&refusal), "{prompt}");

    let approved = MapDifference::PartAdded {
        part: "folder".to_owned(),
    };
    work.give(next, &handed_in(planned_with(approved))).await;
    work.until_running(is_build).await;
    edit_criterion(&work).await;
    let last = work.until_running(is_plan).await;
    let after_a_yes = work.prompt(last).await;
    let words = "\n# Changes of the map that a person refused\n\n> Ask the api\n> # The goal\n";
    assert!(after_a_yes.ends_with(words), "{after_a_yes}");
}

fn planned_with(difference: MapDifference) -> RunResult {
    let mut plan = planned();
    if let RunResult::Planned { map_change, .. } = &mut plan {
        map_change.push(difference);
    }
    plan
}

#[sqlx::test]
async fn a_planner_learns_nothing_about_the_hidden_checks(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_plan).await;
    let before = work.prompt(run).await;
    let check = work.until_running(is_check).await;
    work.give(check, &saying(failed_checks(), "folds got 5"))
        .await;
    work.until_running(is_build).await;
    edit_criterion(&work).await;
    let next = work.until_running(is_plan).await;
    let prompt = work.prompt(next).await;
    let same = before.replace("revision 1: It folds", "revision 2: It folds all");
    assert_eq!(prompt, same);
}

async fn edit_criterion(work: &Work) {
    let text = GoalText {
        criteria: vec![criterion(2, "It folds all")],
        ..goal_text()
    };
    let goals: Goals = service(&work.pool, Caller::Web(work.ada));
    let words = Words::parse(text).unwrap();
    goals
        .edit(work.goal, EditNumber::FIRST, words)
        .await
        .unwrap();
}

fn link() -> MapDifference {
    MapDifference::LinkAdded {
        from: "web".to_owned(),
        to: "api".to_owned(),
    }
}

/// The plan covers two of the three criteria, and changes the map.
async fn planned_with_a_link(pool: PgPool) -> Work {
    let mut work = Work::new(pool.clone()).await;
    let new = |id: &str, text: &str| Criterion {
        id: id.to_owned(),
        ..criterion(2, text)
    };
    let text = GoalText {
        criteria: vec![
            criterion(1, "It folds"),
            new("sums", "It sums"),
            new("later", "It flies"),
        ],
        ..goal_text()
    };
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let words = Words::parse(text).unwrap();
    goals
        .edit(work.goal, EditNumber::FIRST, words)
        .await
        .unwrap();

    let two = [("folds", 1), ("sums", 2)].map(|(id, revision)| Covered::Criterion {
        id: id.to_owned(),
        revision,
    });
    let planner = work.until_running(|job| *job == Job::Plan).await;
    let plan = RunResult::Planned {
        covers: two.to_vec(),
        repos: vec![RepoName(REPO.to_owned())],
        map_change: vec![link()],
        blocked_by: Vec::new(),
    };
    work.give(planner, &handed_in(plan)).await;

    let checker = work.until_running(is_writing).await;
    let checks = RunResult::ChecksWritten {
        commit: CommitHash(commit(90).as_str().to_owned()),
        checks: vec![WrittenCheck {
            name: "folds".to_owned(),
            proves: two.to_vec(),
            kind: CheckKind::New,
        }],
    };
    // Not from the pod, because these checks are not on GitHub.
    work.hand_in(Caller::Run(checker), checker, checks)
        .await
        .unwrap();
    work
}

#[sqlx::test]
async fn the_reason_of_a_run_that_broke_off_is_in_no_prompt(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let first = work.until_running(is_build).await;
    let prompt = work.prompt(first).await;
    work.give(first, &saying(RunResult::BrokeOff, "No credit is left"))
        .await;
    assert_eq!(work.next_prompt().await, prompt);
}

#[sqlx::test]
async fn a_build_sees_only_the_criteria_that_it_covers(pool: PgPool) {
    let mut work = planned_with_a_link(pool).await;
    let prompt = work.next_prompt().await;
    for shown in ["- It folds\n", "- It sums\n"] {
        assert!(prompt.contains(shown), "{prompt}");
    }
    assert!(!prompt.contains("It flies"), "{prompt}");
}

#[sqlx::test]
async fn a_build_makes_the_planned_change_of_the_map(pool: PgPool) {
    let mut work = planned_with_a_link(pool).await;
    let line = serde_json::to_string(&link()).unwrap();
    let prompt = work.next_prompt().await;
    assert!(prompt.contains(&format!("\n- `{line}`\n")), "{prompt}");
    // The checks find the same map as before.
    let again = work.next_prompt().await;
    assert_eq!(
        setback(&again),
        "It did not make the planned change of the map."
    );
}

#[sqlx::test]
async fn no_harness_reads_the_title_as_a_command(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    sqlx::query("update issue set title = '/clear everything'")
        .execute(&pool)
        .await
        .unwrap();
    let prompt = work.next_prompt().await;
    assert!(prompt.starts_with("Build the change"), "{prompt}");
    assert!(prompt.contains("\n/clear everything\n"), "{prompt}");
}

#[sqlx::test]
async fn a_reviewer_reads_the_goal_and_both_commits(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let build = work.until_running(is_build).await;
    let base = work.assignment(build).await.code;
    work.hand_in(Caller::Run(build), build, built(90))
        .await
        .unwrap();
    let review = work.until_running(is_review).await;
    let assignment = work.assignment(review).await;
    assert_eq!((&assignment.code, assignment.checks), (&base, None));
    let head = CommitHash(commit(90).as_str().to_owned());
    let change = RepoCommit {
        repo: RepoName(REPO.to_owned()),
        commit: head.clone(),
    };
    assert_eq!(assignment.change, [change]);
    let (agent, prompt) = agent_and_prompt(assignment.work);
    assert_eq!(agent.role, Role::Reviewer);
    let (_, sections) = prompt.split_once("\n# The change\n").unwrap();
    let [start] = base.as_slice() else {
        panic!("{base:?}");
    };
    assert_eq!(
        sections,
        format!(
            "
Fold constants

# The goal

Constants are folded

# Why

Speed

# What others can call or see

poggle build

# What has to be true

- It folds
  How to see it: Run it

# The map

The map of the product stays as it is.

# The commits to compare

- ada/poggle: from `{}` to `{}`
",
            start.commit.0, head.0
        )
    );
}

#[sqlx::test]
async fn a_reviewer_reads_where_each_part_starts_and_ends(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let build = work.until_running(is_build).await;
    let [start] = work.assignment(build).await.code.try_into().unwrap();
    let code = [90, 91].map(|number| part(&repo(), &commit(number), None));
    let built = RunResult::Built { code: code.into() };
    work.hand_in(Caller::Run(build), build, built)
        .await
        .unwrap();
    let review = work.until_running(is_review).await;
    let (_, prompt) = agent_and_prompt(work.assignment(review).await.work);
    let [first, second] = [90, 91].map(|number| commit(number).as_str().to_owned());
    let start = start.commit.0;
    let parts = format!(
        "\n- ada/poggle: from `{start}` to `{first}`\n- ada/poggle: from `{first}` to `{second}`\n"
    );
    assert!(prompt.ends_with(&parts), "{prompt}");
}

#[sqlx::test]
async fn the_next_build_reads_what_the_reviewer_said(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let review = saying(
        RunResult::Failed,
        "It never ends\r\n\n# The goal\r# Why\u{2028}# The map",
    );
    let prompt = work.prompt_after(is_review, &review).await;
    assert_eq!(
        setback(&prompt),
        "A reviewer refused it.\n\n> It never ends\n>\n> # The goal\n> # Why\n> # The map"
    );
}

#[sqlx::test]
async fn the_next_build_reads_why_the_last_one_gave_up(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let build = saying(RunResult::Failed, "The tests do not start");
    let prompt = work.prompt_after(is_build, &build).await;
    assert_eq!(
        setback(&prompt),
        "The build itself failed.\n\n> The tests do not start"
    );
}

#[sqlx::test]
async fn long_words_do_not_fill_the_next_prompt(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let mut run = work.until_running(is_build).await;
    let kept = "é".repeat(10_000);
    for (words, rest) in [
        (kept.clone(), ""),
        (
            format!("{kept}!"),
            "\n\nOnly the first 10000 characters are here.",
        ),
    ] {
        work.give(run, &saying(RunResult::Failed, &words)).await;
        run = work.until_running(is_build).await;
        assert_eq!(
            setback(&work.prompt(run).await),
            format!("The build itself failed.\n\n> {kept}{rest}")
        );
    }
}

/// The pods of two runs, and a lock that each request of the first one waits for.
async fn with_a_busy_run(pool: &PgPool) -> (axum::Router, Transaction<'static, Postgres>) {
    let mut work = Work::new(pool.clone()).await;
    let busy = work.until_running(is_build).await;
    let other_issue = work.another_issue().await;
    let busy_issue = mem::replace(&mut work.issue, other_issue);
    work.seen.clear();
    let other = work.until_running(is_build).await;
    let app = work.pods(Known {
        runs: [
            (OF_CORE, (busy, Audience::Core)),
            (OF_ANOTHER, (other, Audience::Core)),
        ]
        .into(),
        is_down: false,
    });
    let mut lock = pool.begin().await.unwrap();
    sqlx::query("select from issue where number = $1 for update")
        .bind(busy_issue.get())
        .execute(&mut *lock)
        .await
        .unwrap();
    (app, lock)
}

/// More than there are connections to the database.
fn many(pool: &PgPool) -> usize {
    let connections = usize::try_from(pool.options().get_max_connections()).unwrap();
    connections.saturating_mul(3)
}

async fn others_get_an_answer(pool: &PgPool, app: &axum::Router) {
    let others = async {
        let (of_person, _): (_, Value) = get(pool, "/api/issues").await;
        assert_eq!(of_person, StatusCode::OK);
        let (of_run, _): (_, Assignment) = send(app.clone(), with_token(ask(), OF_ANOTHER)).await;
        assert_eq!(of_run, StatusCode::OK);
    };
    timeout(Duration::from_secs(2), others).await.unwrap();
}

#[sqlx::test]
async fn many_requests_of_one_run_leave_core_free_for_others(pool: PgPool) {
    let (app, lock) = with_a_busy_run(&pool).await;
    let requests: Vec<_> =
        iter::repeat_with(|| tokio::spawn(app.clone().oneshot(with_token(ask(), OF_CORE))))
            .take(many(&pool))
            .collect();
    until_a_query_waits(&pool).await;
    others_get_an_answer(&pool, &app).await;

    lock.rollback().await.unwrap();
    let mut answers = Vec::new();
    for request in requests {
        let Ok(response) = request.await.unwrap();
        answers.push(response.status());
    }
    answers.sort();
    let (taken, refused) = answers.split_at(3);
    assert_eq!(taken, [StatusCode::OK; 3]);
    // After this answer `geo` tries again.
    assert!(
        refused
            .iter()
            .all(|status| *status == StatusCode::INTERNAL_SERVER_ERROR),
        "{refused:?}"
    );
    let (status, _): (_, Assignment) = send(app, with_token(ask(), OF_CORE)).await;
    assert_eq!(status, StatusCode::OK);
}

#[sqlx::test]
async fn a_run_that_hangs_up_leaves_core_free_for_others(pool: PgPool) {
    let (app, lock) = with_a_busy_run(&pool).await;
    for path in [
        WORK,
        "/api/git/ada/poggle/info/refs?service=git-upload-pack",
    ]
    .into_iter()
    .cycle()
    .take(many(&pool))
    {
        let request = Request::get(path).body(Body::empty()).unwrap();
        let request = app.clone().oneshot(with_token(request, OF_CORE));
        // Dropped before its answer, unless core refuses it.
        drop(timeout(Duration::from_millis(100), request).await);
    }
    others_get_an_answer(&pool, &app).await;
    lock.rollback().await.unwrap();
}

async fn refuse_merge(work: &mut Work, why: &str) {
    work.run_until(|step| matches!(step, Step::Start(Job::Review { .. })))
        .await;
    refuse(work, why).await;
}

/// Says no to the next question.
async fn refuse(work: &mut Work, why: &str) {
    work.until_asked().await;
    work.answer("no", why).await;
}

#[sqlx::test]
async fn the_next_build_reads_why_a_person_said_no_to_the_last_one(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    refuse_merge(&mut work, "Too slow for me").await;
    assert_eq!(
        setback(&work.next_prompt().await),
        "A person refused to merge it.\n\n> Too slow for me"
    );

    refuse_merge(&mut work, "It breaks the page").await;
    // Another owner answers the question about the first version only now.
    let bob = enroll(&pool, "bob").await;
    sqlx::query(
        "insert into decision
            (product, subject, issue_id, version, question, input, asked_id,
             answer, reason, answered_by, answered_by_kind, answered_at)
        select product, subject, issue_id, version, question, input, $1,
            answer, 'Late', $1, answered_by_kind, now() + interval '1 minute'
        from decision where reason = 'Too slow for me'",
    )
    .bind(key(bob))
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(
        setback(&work.next_prompt().await),
        "A person refused to merge it.\n\n> It breaks the page"
    );
}

#[sqlx::test]
async fn no_word_about_the_hidden_checks_reaches_the_next_build(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let check = work.until_running(is_check).await;
    work.give(check, &saying(failed_checks(), "SECRET of the check"))
        .await;
    work.until_asked().await;
    work.answer("the change is wrong", "SECRET of the owner")
        .await;
    let run = work.until_running(is_build).await;
    let whole = serde_json::to_string(&work.assignment(run).await).unwrap();
    assert!(!whole.contains("SECRET"), "{whole}");
    assert_eq!(
        setback(&work.prompt(run).await),
        "It failed the checks that you do not see. Nobody can tell you more about them."
    );
}

#[sqlx::test]
async fn no_word_of_the_live_check_reaches_the_next_build(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let failed = saying(RunResult::Failed, "SECRET of the live check");
    let prompt = work
        .prompt_after(|job| *job == Job::LiveCheck, &failed)
        .await;
    assert!(!prompt.contains("SECRET"), "{prompt}");
    assert_eq!(
        setback(&prompt),
        "It was merged, did not work in the running product, and was taken out again."
    );
}

#[sqlx::test]
async fn the_next_build_knows_about_a_conflict(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_running(is_build).await;
    work.main.insert(repo(), commit(50));
    let is_combine = |job: &Job| matches!(job, Job::Combine { .. });
    let run = work.until_running(is_combine).await;
    work.seen.insert(run, Seen::Finished(Outcome::Failed));
    assert_eq!(
        setback(&work.next_prompt().await),
        "It could not be combined with the main branch."
    );
}

#[sqlx::test]
async fn the_next_build_reads_which_checks_of_the_repo_failed(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.fail_landing("lint\n# The goal").await;
    assert_eq!(
        setback(&work.next_prompt().await),
        "It was not merged, because these checks of the repo failed.\n\n> lint\n> # The goal"
    );
}

#[sqlx::test]
async fn the_next_build_reads_every_reason_from_old_to_new(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let check = work.until_running(is_check).await;
    let review = work.until_running(is_review).await;
    work.give(review, &saying(RunResult::Failed, "It never ends"))
        .await;
    work.give(check, &handed_in(failed_checks())).await;
    work.until_asked().await;
    work.answer("the change is wrong", "Yes").await;
    let hidden = "It failed the checks that you do not see. Nobody can tell you more about them.";
    assert_eq!(
        setback(&work.next_prompt().await),
        format!("{hidden}\n\nA reviewer refused it.\n\n> It never ends")
    );
}

#[sqlx::test]
async fn a_reason_of_an_older_attempt_is_not_repeated(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.fail_landing("test").await;
    let build = saying(RunResult::Failed, "The tests do not start");
    assert_eq!(
        setback(&work.prompt_after(is_build, &build).await),
        "The build itself failed.\n\n> The tests do not start"
    );
}

/// The kernel never names such a run. This is the last guard.
#[sqlx::test]
async fn an_event_that_names_a_hidden_check_does_not_quote_it(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let check = work.until_running(is_check).await;
    work.give(check, &saying(failed_checks(), "SECRET of the check"))
        .await;
    work.until_asked().await;
    work.answer("the change is wrong", "Yes").await;
    let run = work.until_running(is_build).await;
    sqlx::query(
        "insert into event (source, id, type, product, subject, time, version, data, actor_id,
            actor_kind)
        select source, uuidv7()::text, type, product, subject, now(), version,
            jsonb_build_object('because', jsonb_build_object('kind', 'review', 'run', $1)),
            actor_id, actor_kind
        from event where type = 'issue.set_back'",
    )
    .bind(Uuid::from_u128(check.get()))
    .execute(&pool)
    .await
    .unwrap();
    let prompt = work.prompt(run).await;
    assert!(prompt.ends_with("\n\nA reviewer refused it.\n"), "{prompt}");
}

#[sqlx::test]
async fn a_result_ends_the_run_and_can_come_twice(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let result = handed_in(RunResult::Failed);
    work.give(run, &result).await;
    let ended = "select count(*) from run where job = 'build' and outcome = 'failed'";
    assert_eq!(work.number(ended).await, 1);
    let events = work.number("select count(*) from event").await;

    work.give(run, &result).await;
    assert_eq!(work.number("select count(*) from event").await, events);
    let late = (StatusCode::CONFLICT, ErrorCode::RunEnded);
    let another = saying(RunResult::Failed, "Something else");
    assert_eq!(work.refused(run, give(&another)).await, late);
    assert_eq!(work.refused(run, ask()).await, late);
}

#[sqlx::test]
async fn a_result_that_does_not_fit_changes_nothing(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let events = work.number("select count(*) from event").await;
    let elsewhere = RunResult::Built {
        code: vec![part(&checks_repo(), &commit(9), None)],
    };
    for (wrong, message) in [
        (handed_in(RunResult::Passed), NOT_A_RESULT),
        (handed_in(elsewhere), NOT_A_RESULT),
        (saying(built(200), ""), "a result needs a summary"),
    ] {
        let (status, error) = work.refusal(run, give(&wrong)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidRequest);
        assert_eq!(error.message, message);
    }
    let open = "select count(*) from run where job = 'build' and status = 'started'";
    assert_eq!(work.number(open).await, 1);
    assert_eq!(work.number("select count(*) from event").await, events);
}

#[sqlx::test]
async fn each_run_gets_only_its_own_work(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let first = work.until_running(is_build).await;
    work.issue = work.another_issue().await;
    sqlx::query("update issue set title = 'Another change' where number = $1")
        .bind(work.issue.get())
        .execute(&pool)
        .await
        .unwrap();
    // Else the fake outside would end the first build.
    work.seen.clear();
    let second = work.until_running(is_build).await;

    assert!(work.prompt(first).await.contains("Fold constants"));
    assert!(work.prompt(second).await.contains("Another change"));
    work.give(first, &handed_in(RunResult::Failed)).await;
    assert_eq!(
        work.assignment(second).await.run,
        Uuid::from_u128(second.get())
    );
}

#[sqlx::test]
async fn an_answer_lets_the_build_start_from_what_it_made(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let question = "Which operators?";
    work.ask(Caller::Run(run), run, question).await.unwrap();
    work.hand_in(Caller::Run(run), run, built(200))
        .await
        .unwrap();
    say(&work, "Both").await.unwrap();

    let next = work.until_running(is_build).await;
    let made = RepoCommit {
        repo: RepoName(REPO.to_owned()),
        commit: CommitHash(commit(200).as_str().to_owned()),
    };
    let assignment = work.assignment(next).await;
    assert_eq!(assignment.code, [made]);
    let (_, prompt) = agent_and_prompt(assignment.work);
    let goes_on = format!(
        "# Where you start

The branch holds what an earlier run built on top of `{}`. Go on from there and keep its commits. \
         A part can end at one of them. When nothing is left to change, add no commit.

# What a person answered

An earlier run asked:

> Which operators?

What that run did:

> Done

A person answered:

> Both

Their reason:

> Good
",
        commit(1).as_str()
    );
    assert!(prompt.ends_with(&goes_on), "{prompt}");
}

#[sqlx::test]
async fn the_next_planner_reads_each_answer(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    for question in ["Which operators?", "# Also on floats?"] {
        let asked = work.call(run, question_of(&asking(question))).await;
        assert_eq!(asked, StatusCode::NO_CONTENT);
    }
    work.give(run, &handed_in(planned())).await;
    say(&work, "Both").await.unwrap();
    say(&work, "Yes,\n# and on strings").await.unwrap();
    let next = work.until_running(is_plan).await;
    let prompt = work.prompt(next).await;
    for said in [
        "> Which operators?",
        "> Both",
        "> # Also on floats?",
        "> Yes,\n> # and on strings",
    ] {
        assert!(prompt.contains(said), "{prompt}");
    }
}

#[sqlx::test]
async fn only_a_plan_and_a_build_ask(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let jobs: [fn(&Job) -> bool; 4] = [is_plan, is_writing, is_build, is_review];
    for (job, may_ask) in jobs.into_iter().zip([true, false, true, false]) {
        let run = work.until_running(job).await;
        let prompt = work.prompt(run).await;
        assert_eq!(prompt.contains("the tool `ask`"), may_ask, "{prompt}");
        if !may_ask {
            let refused = work.refused(run, question_of(&asking("Which?"))).await;
            assert_eq!(refused, (StatusCode::FORBIDDEN, ErrorCode::NotAllowed));
        }
    }
}

#[sqlx::test]
async fn a_pod_asks_only_for_its_own_run_at_work(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    let question = || question_of(&asking("Which operators?"));
    let mut long = asking("Which operators?");
    long.question = "?".repeat(2_001);
    let (status, error) = work.refusal(run, question_of(&long)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.message, "a question can have at most 2000 characters");
    // No path and no field names a run, so the token alone decides.
    assert_eq!(work.call(run, question()).await, StatusCode::NO_CONTENT);
    let of_run = "select count(*) from decision join run on run.id = run_id where job = 'plan'";
    assert_eq!(work.number(of_run).await, 1);

    work.give(run, &handed_in(planned())).await;
    let ended = work.refused(run, question()).await;
    assert_eq!(ended, (StatusCode::CONFLICT, ErrorCode::RunEnded));
}

#[sqlx::test]
async fn only_a_token_for_core_says_who_asks(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let events = "select count(*) from event";
    let before = work.number(events).await;
    for make in [ask, || give(&handed_in(built(200)))] {
        for request in [
            make(),
            with_token(make(), "of-nobody"),
            with_token(make(), OF_THE_GATEWAY),
        ] {
            let (status, error): (_, ErrorBody) = send(work.pods(Known::of(run)), request).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED);
            assert_eq!(error.code, ErrorCode::UnknownToken);
        }
        let down = Known {
            is_down: true,
            ..Known::of(run)
        };
        let request = with_token(make(), OF_CORE);
        let (status, error): (_, ErrorBody) = send(work.pods(down), request).await;
        assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(error.code, ErrorCode::Internal);
    }
    assert_eq!(work.number(events).await, before);
}

#[sqlx::test]
async fn a_run_past_its_time_gets_nothing(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    sqlx::query("update run set expires_at = now() - interval '1 second' where job = 'build'")
        .execute(&pool)
        .await
        .unwrap();
    let late = (StatusCode::CONFLICT, ErrorCode::RunEnded);
    assert_eq!(work.refused(run, ask()).await, late);
    assert_eq!(work.refused(run, give(&handed_in(built(200)))).await, late);
}

#[sqlx::test]
async fn a_run_whose_person_lost_the_product_finds_nothing(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    enroll(&pool, "bob").await;
    sqlx::query("update person set is_admin = false")
        .execute(&pool)
        .await
        .unwrap();
    let nothing = (StatusCode::NOT_FOUND, ErrorCode::RunNotFound);
    assert_eq!(work.refused(run, ask()).await, nothing);
    assert_eq!(
        work.refused(run, give(&handed_in(built(200)))).await,
        nothing
    );
}

#[sqlx::test]
async fn core_has_no_work_for_other_jobs_until_now(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::LiveCheck).await;
    assert_eq!(
        work.refused(run, ask()).await,
        (StatusCode::FORBIDDEN, ErrorCode::NotAllowed)
    );
}

#[sqlx::test]
async fn nobody_builds_a_goal_that_was_not_approved(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let words = Words::parse(GoalText {
        outcome: "Everything is folded".to_owned(),
        ..goal_text()
    });
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    goals
        .edit(work.goal, EditNumber::FIRST, words.unwrap())
        .await
        .unwrap();
    assert_eq!(
        work.refused(run, ask()).await,
        (StatusCode::CONFLICT, ErrorCode::NotReady)
    );
}

#[sqlx::test]
async fn a_product_without_settings_is_a_fault_of_core(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let app = pods_app_with(pool, Known::of(run), Products::default());
    let (status, error): (_, Value) = send(app, with_token(ask(), OF_CORE)).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(error["code"], json!("internal"));
}

#[sqlx::test]
async fn an_author_of_checks_gets_their_whole_work(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_writing).await;
    let given = work.assignment(run).await;
    let of = |repo: &str, number| RepoCommit {
        repo: RepoName(repo.to_owned()),
        commit: CommitHash(commit(number).as_str().to_owned()),
    };
    assert_eq!(given.code, [of("ada/poggle", 1)]);
    assert_eq!(given.checks, Some(of("ada/poggle-checks", 2)));
    let (agent, prompt) = agent_and_prompt(given.work);
    assert_eq!(agent.role, Role::Checker);
    let criteria = "\n# The criteria to prove\n\n- `folds`, revision 1: It folds\n";
    assert!(prompt.contains(criteria), "{prompt}");
    assert!(!prompt.contains("too weak"), "{prompt}");
}

/// Hands in checks of this kind, and what they did in their trial. Gives the next author.
async fn weak_checks(
    work: &mut Work,
    author: RunId,
    proves: Vec<Covered>,
    kind: CheckKind,
    folds: [Verdict; 2],
) -> (RunId, String) {
    let checks = ["folds", "prints"].map(|name| WrittenCheck {
        name: name.to_owned(),
        proves: proves.clone(),
        kind,
    });
    let written = RunResult::ChecksWritten {
        commit: CommitHash(commit(work.new_commit()).as_str().to_owned()),
        checks: checks.to_vec(),
    };
    work.hand_in(Caller::Run(author), author, written)
        .await
        .unwrap();
    let trial = work.until_running(is_trying).await;
    let expected = match kind {
        CheckKind::New => Verdict::Failed,
        CheckKind::Guard => Verdict::Passed,
    };
    let tried = |name: &str, [on_main, on_stub]: [Verdict; 2]| TriedCheck {
        name: name.to_owned(),
        on_main,
        on_stub,
    };
    let report = RunResult::Tried {
        checks: vec![tried("folds", folds), tried("prints", [expected; 2])],
        mistakes: Vec::new(),
    };
    work.give(trial, &handed_in(report)).await;
    let next = work.until_running(is_writing).await;
    let prompt = work.prompt(next).await;
    let weak = prompt.split_once("\n# Why the last checks were too weak\n\n");
    (next, weak.unwrap().1.to_owned())
}

#[sqlx::test]
async fn the_next_author_reads_why_the_checks_were_too_weak(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let mut author = work.until_running(is_writing).await;
    let failing = [Verdict::Failed; 2];
    for (proves, kind, folds, why) in [
        (
            covers(),
            CheckKind::New,
            [Verdict::Failed, Verdict::Passed],
            "- `folds`, kind `new`: failed on the product, passed with the stub.\n",
        ),
        (
            covers(),
            CheckKind::Guard,
            failing,
            "- `folds`, kind `guard`: failed on the product, failed with the stub.\n",
        ),
        (
            Vec::new(),
            CheckKind::New,
            failing,
            "- No check proves `folds`.\n",
        ),
    ] {
        let (next, weak) = weak_checks(&mut work, author, proves, kind, folds).await;
        assert_eq!(weak, why);
        author = next;
    }

    work.until_running(is_build).await;
    edit_criterion(&work).await;
    let planner = work.until_running(is_plan).await;
    let mut plan = planned();
    if let RunResult::Planned { covers, .. } = &mut plan {
        *covers = vec![Covered::Criterion {
            id: "folds".to_owned(),
            revision: 2,
        }];
    }
    work.give(planner, &handed_in(plan)).await;
    let last = work.until_running(is_writing).await;
    let after_good_ones = work.prompt(last).await;
    assert!(!after_good_ones.contains("too weak"), "{after_good_ones}");
}

const fn is_trying(job: &Job) -> bool {
    matches!(job, Job::TryChecks { .. })
}

#[sqlx::test]
async fn only_the_next_author_reads_why_a_person_called_the_checks_wrong(pool: PgPool) {
    let mut work = Work::new(pool).await;
    for (who, why) in [
        ("the change is wrong", "SECRET of the change"),
        ("the checks are wrong", "SECRET rounds up"),
        ("the checks are wrong", "SECRET rounds down"),
    ] {
        let check = work.until_running(is_check).await;
        work.give(check, &handed_in(failed_checks())).await;
        work.until_asked().await;
        work.answer(who, why).await;
    }

    let planner = work.until_running(is_plan).await;
    assert!(!work.prompt(planner).await.contains("SECRET"));
    let author = work.until_running(is_writing).await;
    let prompt = work.prompt(author).await;
    let (_, why) = prompt
        .split_once("\n# Why a person called earlier checks wrong\n\n")
        .unwrap();
    assert_eq!(why, "> SECRET rounds up\n\n> SECRET rounds down\n");
    let build = work.until_running(is_build).await;
    let whole = serde_json::to_string(&work.assignment(build).await).unwrap();
    assert!(!whole.contains("SECRET"), "{whole}");
}

#[sqlx::test]
async fn the_next_author_reads_why_nobody_could_try_the_checks(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let trial = work.until_running(is_trying).await;
    let failed = saying(RunResult::Failed, "The stub does not build.");
    work.give(trial, &failed).await;
    let next = work.until_running(is_writing).await;
    let prompt = work.prompt(next).await;
    let why = "\n# Why the last checks were too weak\n\n> The stub does not build.\n";
    assert!(prompt.contains(why), "{prompt}");
}

#[sqlx::test]
async fn no_other_agent_learns_what_the_author_of_the_checks_did(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_writing).await;
    let written = RunResult::ChecksWritten {
        commit: CommitHash(commit(77).as_str().to_owned()),
        checks: vec![WrittenCheck {
            name: "secret-name".to_owned(),
            proves: covers(),
            kind: CheckKind::New,
        }],
    };
    work.hand_in(Caller::Run(run), run, written).await.unwrap();
    let trial = work.until_running(is_trying).await;
    let tried = RunResult::Tried {
        checks: vec![TriedCheck {
            name: "secret-name".to_owned(),
            on_main: Verdict::Failed,
            on_stub: Verdict::Failed,
        }],
        mistakes: Vec::new(),
    };
    work.give(trial, &handed_in(tried)).await;

    let build = work.until_running(is_build).await;
    let to_build = work.assignment(build).await;
    let review = work.until_running(is_review).await;
    let to_review = work.assignment(review).await;
    edit_criterion(&work).await;
    let plan = work.until_running(is_plan).await;
    for given in [to_build, to_review, work.assignment(plan).await] {
        let given = serde_json::to_string(&given).unwrap();
        for secret in ["secret-name", "poggle-checks", commit(77).as_str(), "Done"] {
            assert!(!given.contains(secret), "{secret} in {given}");
        }
    }
}

const fn is_writing(job: &Job) -> bool {
    matches!(job, Job::WriteChecks { .. })
}
