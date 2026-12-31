use api::{
    changes::ChangeDetails,
    decisions::{Decision, DecisionState, DecisionSubject},
    errors::ErrorCode,
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    approvals::Version,
    issues::IssueState,
    runs::{Job, Outcome},
    steps::Step,
};
use serde_json::{Value, json};
use server::{
    decisions::{Choice, DecisionError, Decisions, NewAnswer},
    people,
};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{answer, get, member},
    work::{REPO, Work, commit, reason, service},
};

fn new(version: &Version, choice: &str) -> NewAnswer {
    NewAnswer {
        version: version.clone(),
        choice: Choice::new(choice),
        reason: reason("Good"),
    }
}

#[sqlx::test]
async fn only_a_person_answers_what_they_read(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    // The issue has a goal once it is planned, and then core asks for a yes to it.
    work.until_asked().await;
    let (id, NewAnswer { version, .. }) = work.open_decisions().await.remove(0);
    let say = async |caller, new: NewAnswer| {
        let decisions: Decisions = service(&pool, caller);
        decisions.answer(id, &new).await
    };
    let bob = member(&pool, "bob").await;
    let refused = say(Caller::Web(bob), new(&version, "yes")).await;
    assert!(matches!(refused, Err(DecisionError::NotAllowed(_))));
    people::make_admin(&pool, bob).await.unwrap();
    let bob = Caller::Web(bob);

    let agent = say(Caller::Geo(work.ada), new(&version, "yes")).await;
    assert!(matches!(agent, Err(DecisionError::NotAllowed(_))));
    let other = say(bob, new(&Version::new("another".to_owned()), "yes")).await;
    assert!(matches!(other, Err(DecisionError::Outdated)));
    let unknown = say(bob, new(&version, "maybe")).await;
    assert!(matches!(unknown, Err(DecisionError::UnknownOption(_))));
    // An admin can answer while ada is away, and only once.
    say(bob, new(&version, "yes")).await.unwrap();
    let again = say(bob, new(&version, "no")).await;
    assert!(matches!(again, Err(DecisionError::Outdated)));
}

#[sqlx::test]
async fn a_question_is_asked_once_and_its_answer_tries_again(pool: PgPool) {
    let mut work = Work::new(pool).await;
    for _ in 0..3_u8 {
        let lost = work.until_running(|job| *job == Job::Plan).await;
        work.seen.remove(&lost);
        assert!(matches!(
            work.step().await,
            Step::End(_, Outcome::Broken(_))
        ));
    }
    assert!(matches!(work.take().await.unwrap(), Step::Ask(_)));
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    assert_eq!(work.open_decisions().await.len(), 1);
    work.say_yes().await;
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

async fn questions(work: &Work) -> Vec<Decision> {
    let path = format!("/api/issues/{}/change", work.issue);
    let (_, change): (_, ChangeDetails) = get(&work.pool, &path).await;
    change.decisions
}

async fn open(work: &Work) -> Vec<Decision> {
    let mut questions = questions(work).await;
    questions.retain(|one| matches!(one.state, DecisionState::Open { .. }));
    questions
}

fn yes_to(question: &Decision) -> Value {
    json!({"version": question.version, "option": "yes", "reason": "It is\nwhat I want"})
}

#[sqlx::test]
async fn a_person_answers_on_the_page(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let question = open(&work).await.remove(0);
    let yes = yes_to(&question);
    assert_eq!(
        answer(&pool, question.id, &yes).await,
        (StatusCode::NO_CONTENT, None)
    );

    let answered = questions(&work).await.remove(0);
    assert_eq!(answered.version, question.version);
    let state = serde_json::to_value(&answered.state).unwrap();
    assert_eq!(state["answer"]["option"], "yes");
    assert_eq!(state["answer"]["reason"], "It is\nwhat I want");
    assert_eq!(
        state["answer"]["by"],
        json!({"kind": "person", "login": "ada"})
    );

    let again = answer(&pool, question.id, &yes).await;
    assert_eq!(again, (StatusCode::CONFLICT, Some(ErrorCode::Outdated)));
}

#[sqlx::test]
async fn an_answer_that_does_not_fit_saves_nothing(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let question = open(&work).await.remove(0);
    let refused = (StatusCode::BAD_REQUEST, Some(ErrorCode::InvalidRequest));
    for (field, wrong) in [
        ("reason", ""),
        ("reason", " \n"),
        ("reason", "Yes\0"),
        ("option", "maybe"),
    ] {
        let mut body = yes_to(&question);
        body[field] = json!(wrong);
        assert_eq!(
            answer(&pool, question.id, &body).await,
            refused,
            "{wrong:?}"
        );
    }
    let mut other = yes_to(&question);
    other["version"] = json!("another");
    let outdated = (StatusCode::CONFLICT, Some(ErrorCode::Outdated));
    assert_eq!(answer(&pool, question.id, &other).await, outdated);
    let missing = (StatusCode::NOT_FOUND, Some(ErrorCode::DecisionNotFound));
    let unknown = answer(&pool, Uuid::nil(), &yes_to(&question)).await;
    assert_eq!(unknown, missing);
    assert_eq!(open(&work).await, [question]);
}

#[sqlx::test]
async fn a_yes_covers_only_the_commit_that_was_read(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Ship))
        .await;
    work.until_asked().await;
    let read = open(&work).await.remove(0);
    assert!(matches!(read.subject, DecisionSubject::Merge { .. }));

    // A newer build, without the whole way to it.
    sqlx::query("alter table run disable trigger a_result_is_final")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("update run set output = $1 where job = 'build'")
        .bind(json!({"head": {REPO: commit(99).as_str()}}))
        .execute(&pool)
        .await
        .unwrap();
    let yes = yes_to(&read);
    assert_eq!(
        answer(&pool, read.id, &yes).await,
        (StatusCode::NO_CONTENT, None)
    );
    work.until_asked().await;
    let new = open(&work).await;
    assert_eq!(new.len(), 1);
    assert_eq!(new[0].subject, read.subject);
    assert_ne!(new[0].version, read.version);
}
