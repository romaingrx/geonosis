//! A run asks a person something and ends, and the answer starts its job again.

use api::runs::RunResult;
use kernel::{
    actors::Caller,
    gates::{BROKEN_LIMIT, Gap},
    ids::{DecisionId, RunId},
    issues::IssueState,
    repos::Commits,
    runs::{Intent, Job, Moment, NotAccepted},
    steps::{Launch, Question, Step},
};
use serde_json::json;
use server::{
    claims::Claims,
    decisions::{Choice, DecisionError, Decisions, Earlier, EmptyChoice, NewAnswer, earlier},
    issues::Issues,
    runs::HandInError,
};
use sqlx::PgPool;

use crate::work::{Work, commit, question, reason, repo, service};

const QUESTIONS: &str = "select count(*) from decision where question = 'Which operators?'";
/// Those that wait for the owner of their issue.
const FOR_THE_OWNER: &str = "select count(*) from decision join issue on issue.id = issue_id
    where question = 'Which operators?' and asked_id = owner_id and answer is null";
const OPEN: &str = "select count(*) from run where status = 'started'";
const FAILURES: &str = "select failures::bigint from issue";

const fn is_build(job: &Job) -> bool {
    matches!(job, Job::Build { .. })
}

fn left(number: u8) -> Commits {
    Commits::from([(repo(), commit(number))])
}

fn asks() -> RunResult {
    question("Which operators?", None)
}

/// A plan runs, asks and ends.
async fn asked(work: &mut Work) -> RunId {
    let run = work.until_running(|job| *job == Job::Plan).await;
    work.hand_in(Caller::Run(run), run, asks()).await.unwrap();
    run
}

async fn say(work: &Work, choice: &str) -> Result<(), DecisionError> {
    say_because(work, choice, "Good").await
}

async fn say_because(work: &Work, choice: &str, why: &str) -> Result<(), DecisionError> {
    let (id, answer) = work.open_decisions().await.remove(0);
    let decisions: Decisions = service(&work.pool, Caller::Web(work.ada));
    let answer = NewAnswer {
        choice: Choice::parse(choice).unwrap(),
        reason: reason(why),
        ..answer
    };
    decisions.answer(id, &answer).await
}

#[sqlx::test]
async fn a_question_and_the_end_of_its_run_are_saved_together(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    // Core stops right after it wrote one of the two.
    sqlx::raw_sql(
        "create function stop() returns trigger language plpgsql
            as $$ begin perform pg_terminate_backend(pg_backend_pid()); return new; end $$",
    )
    .execute(&pool)
    .await
    .unwrap();
    for (create, drop) in [
        (
            "create trigger stop after insert on decision execute function stop()",
            "drop trigger stop on decision",
        ),
        (
            "create trigger stop after update on run execute function stop()",
            "drop trigger stop on run",
        ),
    ] {
        sqlx::raw_sql(create).execute(&pool).await.unwrap();
        let stopped = work.hand_in(Caller::Run(run), run, asks()).await;
        assert!(
            matches!(stopped, Err(HandInError::Database(_))),
            "{stopped:?}"
        );
        sqlx::raw_sql(drop).execute(&pool).await.unwrap();
        let saved = (work.number(QUESTIONS).await, work.number(OPEN).await);
        assert_eq!(saved, (0, 1), "{create}");
    }

    // The answer to the first one can get lost.
    for _ in 0..2_u8 {
        work.hand_in(Caller::Run(run), run, asks()).await.unwrap();
    }
    assert_eq!(work.step().await, Step::Remove(run));
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    assert_eq!(
        (
            work.number(QUESTIONS).await,
            work.number(FOR_THE_OWNER).await,
            work.number(OPEN).await
        ),
        (1, 1, 0)
    );
}

#[sqlx::test]
async fn the_owner_picks_an_option_or_answers_in_own_words(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    for choice in ["Only sums", "Sums first, and products next week"] {
        asked(&mut work).await;
        say(&work, choice).await.unwrap();
    }
    let run = work.until_running(|job| *job == Job::Plan).await;
    let said: Vec<_> = earlier(&pool, run)
        .await
        .unwrap()
        .into_iter()
        .map(|earlier| earlier.answer.to_string())
        .collect();
    assert_eq!(said, ["Only sums", "Sums first, and products next week"]);
}

#[test]
fn nobody_can_answer_nothing() {
    for blank in ["", " \n"] {
        assert_eq!(Choice::parse(blank), Err(EmptyChoice));
        serde_json::from_value::<Choice>(json!(blank)).unwrap_err();
    }
}

#[sqlx::test]
async fn a_question_of_core_takes_only_its_options(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_help_is_asked().await;
    let own = say(&work, "Ask somebody else").await;
    assert!(matches!(own, Err(DecisionError::UnknownOption(_))));
    say(&work, "try again").await.unwrap();
}

#[sqlx::test]
async fn the_next_run_reads_what_was_asked_done_and_answered(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let first = asked(&mut work).await;
    assert_eq!(earlier(&pool, first).await.unwrap(), []);
    let why = "Products overflow,\nso they can wait";
    say_because(&work, "Both", why).await.unwrap();

    let next = work.until_running(|job| *job == Job::Plan).await;
    let told = Earlier {
        question: "Which operators?".to_owned(),
        summary: "Done".to_owned(),
        answer: Choice::parse("Both").unwrap(),
        reason: why.to_owned(),
    };
    assert_eq!(earlier(&pool, next).await.unwrap(), [told]);
    let build = work.until_running(is_build).await;
    assert_eq!(
        earlier(&pool, build).await.unwrap(),
        [],
        "another job asked it"
    );
}

#[sqlx::test]
async fn questions_count_as_no_failure_and_forgive_none(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    for _ in 0..2_u8 {
        let run = work.until_running(is_build).await;
        work.hand_in(Caller::Run(run), run, RunResult::Failed)
            .await
            .unwrap();
        work.run_until(|step| matches!(step, Step::Back { .. }))
            .await;
    }
    let run = work.until_running(is_build).await;
    let asks = question("Which operators?", Some(50));
    work.hand_in(Caller::Run(run), run, asks).await.unwrap();
    say(&work, "Both").await.unwrap();
    assert_eq!(work.number(FAILURES).await, 2);
    assert_eq!(
        work.number("select returns::bigint from issue").await,
        2,
        "an answer forgives nothing"
    );

    let last = work.until_running(is_build).await;
    assert_eq!(earlier(&pool, last).await.unwrap().len(), 1);
    work.hand_in(Caller::Run(last), last, RunResult::Failed)
        .await
        .unwrap();
    let help = Step::Ask(Question::Help(Gap::TooManyAttempts));
    work.run_until(|step| *step == help).await;
    assert_eq!(work.open_decisions().await.len(), 0);
    assert_eq!(work.number(FAILURES).await, 0, "core asked this one");
}

#[sqlx::test]
async fn a_job_can_ask_more_often_than_it_can_break(pool: PgPool) {
    let mut work = Work::new(pool).await;
    for _ in 0..=BROKEN_LIMIT {
        let run = asked(&mut work).await;
        assert_eq!(work.step().await, Step::Remove(run));
        assert_eq!(work.take().await.unwrap(), Step::Wait);
        say(&work, "Both").await.unwrap();
    }
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn only_a_run_at_work_can_ask(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let ended = work.until_running(|job| *job == Job::Plan).await;
    let planned = work.planned();
    work.hand_in(Caller::Run(ended), ended, planned)
        .await
        .unwrap();
    let old = work.hand_in(Caller::Run(ended), ended, asks()).await;
    assert!(has_ended(&old), "{old:?}");

    work.until_claimable().await;
    let claims: Claims = service(&pool, Caller::Geo(work.ada));
    let lost = claims
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await
        .unwrap();
    let in_time = work.now;
    work.now = Moment(work.now.0.saturating_add(86_400));
    let ask = || question("Which operators?", Some(50));
    let late = work.hand_in(Caller::Geo(work.ada), lost, ask()).await;
    assert!(has_ended(&late), "{late:?}");

    work.now = in_time;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Not needed"))
        .await
        .unwrap();
    let dropped = work.hand_in(Caller::Geo(work.ada), lost, ask()).await;
    assert!(has_ended(&dropped), "{dropped:?}");
    assert_eq!(work.number(QUESTIONS).await, 0);
}

const fn has_ended(result: &Result<(), HandInError>) -> bool {
    matches!(result, Err(HandInError::NotAccepted(NotAccepted::Ended)))
}

#[sqlx::test]
async fn a_plan_that_asks_has_no_commits(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let asks = question("Which operators?", Some(50));
    let refused = work.hand_in(Caller::Run(run), run, asks).await;
    assert!(matches!(
        refused,
        Err(HandInError::NotAccepted(NotAccepted::WrongResult))
    ));
    assert_eq!(work.number(QUESTIONS).await, 0);
}

#[sqlx::test]
async fn a_build_goes_on_from_its_commits_after_another_issue_landed(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let old_main = work.main.clone();
    let run = work.until_running(is_build).await;
    let asks = question("Which operators?", Some(50));
    work.hand_in(Caller::Run(run), run, asks).await.unwrap();
    let (waiting, _) = work.open_decisions().await.remove(0);
    assert_eq!(work.step().await, Step::Remove(run));

    let first = work.issue;
    work.issue = work.another_issue().await;
    until_closed_beside(&mut work, waiting).await;
    assert_ne!(work.main, old_main);

    work.issue = first;
    say(&work, "Both").await.unwrap();
    let next = work.run_until(|step| matches!(step, Step::Start(_))).await;
    let build = Job::Build {
        base: old_main,
        start: left(50),
    };
    assert_eq!(next, Step::Start(build.clone()));
    let launched = work.step().await;
    assert!(
        matches!(&launched, Step::Launch(Launch::Pod(sent)) if sent.job == build),
        "{launched:?}"
    );
    let is_landing = |step: &Step| matches!(step, Step::Start(Job::Combine { .. } | Job::Land(_)));
    let combine = Job::Combine {
        intent: Intent::Change,
        base: work.main.clone(),
    };
    assert_eq!(work.run_until(is_landing).await, Step::Start(combine));
    work.run_until(|step| *step == Step::Advance(IssueState::Closed))
        .await;
}

/// Closes the issue without an answer to the question of the other one.
async fn until_closed_beside(work: &mut Work, waiting: DecisionId) {
    let decisions: Decisions = service(&work.pool, Caller::Web(work.ada));
    loop {
        let step = work.take().await.unwrap();
        if matches!(step, Step::Ask(_)) {
            for (id, answer) in work.open_decisions().await {
                if id != waiting {
                    decisions.answer(id, &answer).await.unwrap();
                }
            }
        } else {
            work.follow(&step).await;
        }
        if step == Step::Advance(IssueState::Closed) {
            break;
        }
    }
}
