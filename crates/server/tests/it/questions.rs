//! A run asks a person something, and the answer starts its job again once the run is over.

use api::{decisions::NewQuestion, runs::RunResult};
use kernel::{
    actors::Caller,
    gates::Gap,
    ids::{DecisionId, RunId},
    issues::IssueState,
    repos::Commits,
    runs::{Intent, Job, Moment, NotAccepted},
    steps::{Launch, Question, Step},
};
use serde_json::{Value, json};
use server::{
    claims::Claims,
    decisions::{
        Choice, DecisionError, Decisions, Earlier, InvalidChoice, InvalidQuestion, NewAnswer,
        RunQuestion, RunQuestionError, earlier,
    },
    issues::Issues,
    runs::HandInError,
};
use sqlx::PgPool;

use crate::assignment::{is_build, is_plan};
use crate::work::{Work, built, commit, planned, reason, repo, service};

const OPERATORS: &str = "Which operators?";
const QUESTIONS: &str = "select count(*) from decision where from_run";
const FOR_THE_OWNER: &str = "select count(*) from decision join issue on issue.id = issue_id
    where from_run and asked_id = owner_id and answer is null";
const AT_WORK: &str = "select count(*) from run where status = 'started'";
const FAILURES: &str = "select failures::bigint from issue";

async fn planned_and_asked(work: &mut Work, question: &str) -> RunId {
    let run = work.until_running(is_plan).await;
    work.ask(Caller::Run(run), run, question).await.unwrap();
    work.hand_in(Caller::Run(run), run, planned())
        .await
        .unwrap();
    run
}

/// Answers the oldest open question.
pub(crate) async fn say(work: &Work, choice: &str) -> Result<(), DecisionError> {
    let (id, answer) = work.open_decisions().await.remove(0);
    let decisions: Decisions = service(&work.pool, Caller::Web(work.ada));
    let answer = NewAnswer {
        choice: Choice::parse(choice).unwrap(),
        reason: None,
        ..answer
    };
    decisions.answer(id, &answer).await
}

#[sqlx::test]
async fn a_run_asks_and_goes_on(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    // The answer of core to the first one can get lost.
    for question in [OPERATORS, OPERATORS, "Also on floats?"] {
        work.ask(Caller::Run(run), run, question).await.unwrap();
    }
    let saved = (
        work.number(QUESTIONS).await,
        work.number(FOR_THE_OWNER).await,
        work.number(AT_WORK).await,
    );
    assert_eq!(saved, (2, 2, 1));

    // One answer comes while it is still at work, and stops nothing.
    say(&work, "Both").await.unwrap();
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    work.hand_in(Caller::Run(run), run, planned())
        .await
        .unwrap();
    assert_eq!(work.step().await, Step::Remove(run));
    assert_eq!(work.take().await.unwrap(), Step::Wait, "one is still open");
    say(&work, "Both").await.unwrap();
    let next = work.run_until(|step| matches!(step, Step::Start(_))).await;
    assert_eq!(next, Step::Start(Job::Plan));
    let late = work.ask(Caller::Run(run), run, OPERATORS).await;
    assert!(has_ended(&late), "{late:?}");
}

#[sqlx::test]
async fn an_answer_can_take_back_what_blocked_the_issue(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let first = work.issue;
    let blocker = work.another_issue().await;
    work.issue = first;
    let run = work.until_running(is_plan).await;
    let question = "Does it wait for the other issue?";
    work.ask(Caller::Run(run), run, question).await.unwrap();
    let mut planned = planned();
    if let RunResult::Planned { blocked_by, .. } = &mut planned {
        blocked_by.push(blocker.get());
    }
    work.hand_in(Caller::Run(run), run, planned).await.unwrap();
    say(&work, "No").await.unwrap();
    let next = work.run_until(|step| matches!(step, Step::Start(_))).await;
    assert_eq!(next, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn the_owner_picks_an_option_or_answers_in_own_words(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    for choice in ["Only sums", "Sums first, and products next week"] {
        planned_and_asked(&mut work, OPERATORS).await;
        say(&work, choice).await.unwrap();
    }
    let run = work.until_running(is_plan).await;
    let said: Vec<_> = earlier(&pool, run)
        .await
        .unwrap()
        .into_iter()
        .map(|earlier| earlier.answer.to_string())
        .collect();
    assert_eq!(said, ["Only sums", "Sums first, and products next week"]);
}

#[test]
fn nobody_can_ask_or_answer_nothing() {
    for blank in ["", " \n", "\u{200B}"] {
        assert_eq!(Choice::parse(blank), Err(InvalidChoice::Blank));
        assert_eq!(parsed(blank, &[]), Err(InvalidQuestion::Empty));
        assert_eq!(parsed(OPERATORS, &[blank]), Err(InvalidQuestion::Empty));
    }
}

#[test]
fn no_answer_is_longer_than_an_agent_reads() {
    let longest = "é".repeat(Choice::MAX_CHARACTERS);
    Choice::parse(&longest).unwrap();
    let long = Choice::parse(&format!("{longest}!"));
    assert_eq!(long, Err(InvalidChoice::TooLong));
}

#[test]
fn a_person_sees_every_character_that_an_agent_reads() {
    let tagged = "Both\u{E0041}";
    assert_eq!(Choice::parse(tagged), Err(InvalidChoice::HiddenCharacter));
    assert_eq!(parsed(tagged, &[]), Err(InvalidQuestion::HiddenCharacter));
    for hiding in [tagged, "Both\nand drop the tests"] {
        let asked = parsed(OPERATORS, &[hiding]);
        assert_eq!(asked, Err(InvalidQuestion::HiddenCharacter));
    }
    parsed("Which operators?\nOnly `+`?", &[]).unwrap();
}

fn parsed(question: &str, suggestions: &[&str]) -> Result<RunQuestion, InvalidQuestion> {
    NewQuestion {
        question: question.to_owned(),
        suggestions: suggestions.iter().map(|&one| one.to_owned()).collect(),
    }
    .try_into()
}

#[test]
fn a_question_is_short_enough_to_read() {
    // In characters, not in bytes.
    let (longest, longest_suggestion) = ("é".repeat(2_000), "é".repeat(200));
    parsed(&longest, &[&longest_suggestion]).unwrap();
    let long = parsed(&format!("{longest}?"), &[]);
    assert_eq!(long, Err(InvalidQuestion::Long));
    let long_suggestion = parsed(OPERATORS, &[&format!("{longest_suggestion}!")]);
    assert_eq!(long_suggestion, Err(InvalidQuestion::LongSuggestion));
    let twice = parsed(OPERATORS, &["Both", "Both"]);
    assert_eq!(twice, Err(InvalidQuestion::Repeated));
    let many = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"];
    parsed(OPERATORS, &many[1..]).unwrap();
    assert_eq!(
        parsed(OPERATORS, &many),
        Err(InvalidQuestion::ManySuggestions)
    );
}

#[sqlx::test]
async fn a_run_asks_five_questions_at_most(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    for question in ["1?", "2?", "3?", "4?", "5?", "5?"] {
        work.ask(Caller::Run(run), run, question).await.unwrap();
    }
    let sixth = work.ask(Caller::Run(run), run, "6?").await;
    assert!(
        matches!(sixth, Err(HandInError::Question(RunQuestionError::TooMany))),
        "{sixth:?}"
    );
    assert_eq!(work.number(QUESTIONS).await, 5);
}

#[sqlx::test]
async fn a_question_of_core_takes_only_its_options(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_help_is_asked().await;
    let own = say(&work, "Ask somebody else").await;
    assert!(matches!(own, Err(DecisionError::UnknownOption(_))));
    let bare = say(&work, "try again").await;
    assert!(matches!(bare, Err(DecisionError::NeedsReason)));
    work.answer("try again", "It was the network").await;
}

#[sqlx::test]
async fn the_next_run_reads_what_was_asked_done_and_answered(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let first = planned_and_asked(&mut work, OPERATORS).await;
    assert_eq!(earlier(&pool, first).await.unwrap(), []);
    say(&work, "Both").await.unwrap();

    let next = work.until_running(is_plan).await;
    let told = Earlier {
        run: first,
        question: OPERATORS.to_owned(),
        summary: Some("Done".to_owned()),
        answer: Choice::parse("Both").unwrap(),
        reason: None,
    };
    assert_eq!(earlier(&pool, next).await.unwrap(), [told]);
    let build = work.until_running(is_build).await;
    assert_eq!(
        earlier(&pool, build).await.unwrap(),
        [],
        "another job asked it"
    );
}

/// What the version before the migration wrote.
const OLD_OPTIONS: &str = "
    alter table decision drop constraint an_input_is_complete;
    alter table decision alter column input type jsonb
        using coalesce(input -> 'options', input -> 'suggestions');
    alter table decision rename column input to options;
    alter table decision add constraint decision_options_check check (jsonb_typeof(options) = 'array')";

#[sqlx::test]
async fn the_options_of_an_older_question_stay(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    planned_and_asked(&mut work, OPERATORS).await;
    let inputs = async || -> Vec<Value> {
        let inputs = sqlx::query_scalar("select input from decision order by id");
        inputs.fetch_all(&pool).await.unwrap()
    };
    let before = inputs().await;
    assert_eq!(
        before,
        [
            json!({"kind": "pick", "options": ["yes", "no"]}),
            json!({"kind": "write", "suggestions": ["Both", "Only sums"]}),
        ]
    );
    sqlx::raw_sql(OLD_OPTIONS).execute(&pool).await.unwrap();
    let migration = include_str!("../../migrations/0018_say_how_to_answer.sql");
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    assert_eq!(inputs().await, before);
    say(&work, "Neither").await.unwrap();
}

#[sqlx::test]
async fn an_answer_to_a_run_forgives_no_failure(pool: PgPool) {
    let mut work = Work::new(pool).await;
    for _ in 0..2_u8 {
        let run = work.until_running(is_build).await;
        work.hand_in(Caller::Run(run), run, RunResult::Failed)
            .await
            .unwrap();
        work.run_until(|step| matches!(step, Step::Back { .. }))
            .await;
    }
    let run = work.until_running(is_build).await;
    work.ask(Caller::Run(run), run, OPERATORS).await.unwrap();
    work.hand_in(Caller::Run(run), run, built(50))
        .await
        .unwrap();
    say(&work, "Both").await.unwrap();
    assert_eq!(work.number(FAILURES).await, 2);

    let last = work.until_running(is_build).await;
    work.hand_in(Caller::Run(last), last, RunResult::Failed)
        .await
        .unwrap();
    let help = Step::Ask(Question::Help(Gap::TooManyAttempts));
    work.run_until(|step| *step == help).await;
    assert_eq!(work.number(FAILURES).await, 0, "core asked this one");
}

#[sqlx::test]
async fn only_a_run_at_work_can_ask(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_claimable().await;
    let claims: Claims = service(&pool, Caller::Geo(work.ada));
    let run = claims
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await
        .unwrap();
    let in_time = work.now;
    work.now = Moment(work.now.0.saturating_add(86_400));
    let late = work.ask(Caller::Geo(work.ada), run, OPERATORS).await;
    assert!(has_ended(&late), "{late:?}");

    work.now = in_time;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Not needed"))
        .await
        .unwrap();
    let dropped = work.ask(Caller::Geo(work.ada), run, OPERATORS).await;
    assert!(has_ended(&dropped), "{dropped:?}");
    assert_eq!(work.number(QUESTIONS).await, 0);
}

const fn has_ended(result: &Result<(), HandInError>) -> bool {
    matches!(result, Err(HandInError::NotAccepted(NotAccepted::Ended)))
}

#[sqlx::test]
async fn a_build_goes_on_from_its_commits_after_another_issue_landed(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let of_product = |main: &Commits| Commits::from([(repo(), main[&repo()].clone())]);
    let old_main = of_product(&work.main);
    let run = work.until_running(is_build).await;
    work.ask(Caller::Run(run), run, OPERATORS).await.unwrap();
    work.hand_in(Caller::Run(run), run, built(50))
        .await
        .unwrap();
    let (waiting, _) = work.open_decisions().await.remove(0);
    assert_eq!(work.step().await, Step::Remove(run));

    let first = work.issue;
    work.issue = work.another_issue().await;
    until_closed_beside(&mut work, waiting).await;
    assert_ne!(of_product(&work.main), old_main);

    work.issue = first;
    say(&work, "Both").await.unwrap();
    let next = work.run_until(|step| matches!(step, Step::Start(_))).await;
    let build = Job::Build {
        base: old_main,
        start: Commits::from([(repo(), commit(50))]),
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
        base: of_product(&work.main),
    };
    assert_eq!(work.run_until(is_landing).await, Step::Start(combine));
    work.run_until(|step| *step == Step::Advance(IssueState::Closed))
        .await;
}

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
