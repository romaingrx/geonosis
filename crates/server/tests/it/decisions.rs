use std::slice;

use api::{
    changes::ChangeDetails,
    decisions::{Decision, DecisionState, DecisionSubject, FailedChecks, Input},
    errors::ErrorCode,
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    approvals::Version,
    issues::IssueState,
    runs::{Job, Outcome},
    steps::{Blame, Step},
};
use serde_json::{Value, json};
use server::decisions::{Choice, DecisionError, Decisions, NewAnswer};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{answer, get, get_as, key, member},
    work::{REPO, Work, commit, failed_checks, reason, service},
};

fn new(version: &Version, choice: &str) -> NewAnswer {
    NewAnswer {
        version: version.clone(),
        choice: Choice::parse(choice).unwrap(),
        reason: Some(reason("Good")),
    }
}

#[sqlx::test]
async fn only_a_person_answers_what_they_read(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let (id, NewAnswer { version, .. }) = work.open_decisions().await.remove(0);
    let say = async |caller, new: NewAnswer| {
        let decisions: Decisions = service(&pool, caller);
        decisions.answer(id, &new).await
    };
    let bob = member(&pool, "bob").await;
    let refused = say(Caller::Web(bob), new(&version, "yes")).await;
    assert!(matches!(refused, Err(DecisionError::NotAllowed(_))));
    sqlx::query("update person set is_admin = true where id = $1")
        .bind(key(bob))
        .execute(&pool)
        .await
        .unwrap();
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
    assert_eq!(
        state["answer"]["reason"],
        json!({"kind": "shown", "text": "It is\nwhat I want"})
    );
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
async fn only_a_yes_to_an_approval_needs_no_reason(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let goal = open(&work).await.remove(0);
    let without_reason = |question: &Decision, option: &str| json!({"version": question.version, "option": option, "reason": null});
    let refused = (StatusCode::BAD_REQUEST, Some(ErrorCode::InvalidRequest));
    let no = answer(&pool, goal.id, &without_reason(&goal, "no")).await;
    assert_eq!(no, refused);
    let left_out = json!({"version": goal.version, "option": "yes"});
    assert_eq!(answer(&pool, goal.id, &left_out).await, refused);
    assert_eq!(open(&work).await, slice::from_ref(&goal));

    let yes = answer(&pool, goal.id, &without_reason(&goal, "yes")).await;
    assert_eq!(yes, (StatusCode::NO_CONTENT, None));
    let answered = questions(&work).await.remove(0);
    let DecisionState::Answered { answer: said, .. } = answered.state else {
        panic!("the question is still open")
    };
    assert_eq!((said.option.as_str(), said.reason), ("yes", None));

    for _ in 0..3_u8 {
        let lost = work.until_running(|job| *job == Job::Plan).await;
        work.seen.remove(&lost);
        work.step().await;
    }
    work.take().await.unwrap();
    let question = open(&work).await.remove(0);
    assert!(matches!(question.subject, DecisionSubject::Question { .. }));
    let Input::Pick { options } = &question.input else {
        panic!("core takes only its own options")
    };
    for option in options {
        let other = answer(&pool, question.id, &without_reason(&question, option)).await;
        assert_eq!(other, refused, "{option}");
    }
    assert_eq!(open(&work).await, [question]);
}

/// Every answer had a reason before migration 7.
#[sqlx::test]
async fn answers_from_before_stay_as_they_are(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    work.say_yes().await;
    let before = questions(&work).await;
    assert!(matches!(before[0].state, DecisionState::Answered { .. }));
    sqlx::raw_sql(
        "alter table decision
            drop constraint only_an_answer_has_a_reason,
            drop constraint an_answer_is_whole,
            add constraint an_answer_is_whole check (
                num_nonnulls(answer, reason, answered_by, answered_by_kind, answered_at) in (0, 5)
            )",
    )
    .execute(&pool)
    .await
    .unwrap();

    sqlx::raw_sql(include_str!("../../migrations/0007_yes_without_reason.sql"))
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(questions(&work).await, before);
}

#[sqlx::test]
async fn a_yes_covers_only_the_commit_that_was_read(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Ship))
        .await;
    work.until_asked().await;
    let read = open(&work).await.remove(0);
    assert!(matches!(read.subject, DecisionSubject::Merge { .. }));

    // Stands in for a newer build.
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
    assert!(matches!(new[0].subject, DecisionSubject::Merge { .. }));
    assert_ne!(new[0].version, read.version);
}

#[sqlx::test]
async fn a_yes_without_a_reason_is_in_the_history(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Ship))
        .await;
    work.until_asked().await;
    let merge = open(&work).await.remove(0);
    let yes = json!({"version": merge.version, "option": "yes", "reason": null});
    assert_eq!(
        answer(&pool, merge.id, &yes).await,
        (StatusCode::NO_CONTENT, None)
    );
    let history = format!("/api/issues/{}/history", work.issue);
    let (_, page): (_, Value) = get(&pool, &history).await;
    let change = &page["items"][0]["change"];
    assert_eq!(change["kind"], "answered", "{page}");
    assert_eq!(change["option"], "yes");
    assert_eq!(change["reason"], Value::Null);
}

#[sqlx::test]
async fn what_is_said_about_a_failed_check_stays_hidden_while_the_issue_is_open(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work
        .until_running(|job| matches!(job, Job::Check { .. }))
        .await;
    work.hand_in(Caller::Run(run), run, failed_checks())
        .await
        .unwrap();
    work.until_asked().await;
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    let subject = |found| DecisionSubject::FailedCheck {
        issue: work.issue.get(),
        run: Uuid::from_u128(run.get()),
        found,
    };
    let found = FailedChecks {
        names: vec!["SECRET name".to_owned()],
        summary: Some("Done".to_owned()),
    };
    let question = open(&work).await.remove(0);
    assert_eq!(question.subject, subject(Some(found)));
    let bob = member(&pool, "bob").await;
    let change_page = format!("/api/issues/{}/change", work.issue);
    let (_, change): (_, ChangeDetails) = get_as(&pool, bob, &change_page).await;
    assert_eq!(change.decisions.last().unwrap().subject, subject(None));

    work.answer("the checks are wrong", "SECRET").await;
    let answered = questions(&work).await.pop().unwrap();
    assert_eq!(answered.subject, subject(None));
    let history = format!("/api/issues/{}/history", work.issue);
    for path in [&history, &change_page] {
        let (_, page): (_, Value) = get(&pool, path).await;
        let page = page.to_string();
        assert!(!page.contains("SECRET"), "{page}");
        assert!(page.contains("the checks are wrong"), "{page}");
        assert!(page.contains(r#""reason":{"kind":"hidden"}"#), "{page}");
    }
    let back = work
        .run_until(|step| matches!(step, Step::Back { .. }))
        .await;
    let to_plan = Step::Back {
        to: IssueState::Plan,
        blame: Blame::Nobody,
    };
    assert_eq!(back, to_plan);

    sqlx::query("update issue set state = 'closed', dropped_because = 'Enough'")
        .execute(&pool)
        .await
        .unwrap();
    let (_, page): (_, Value) = get(&pool, &history).await;
    assert!(page.to_string().contains("SECRET"), "{page}");
}

#[sqlx::test]
async fn the_reason_to_go_on_after_failed_checks_stays_hidden_too(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    for failures in 1..=3 {
        let run = work
            .until_running(|job| matches!(job, Job::Check { .. }))
            .await;
        work.hand_in(Caller::Run(run), run, failed_checks())
            .await
            .unwrap();
        work.until_asked().await;
        work.answer("the change is wrong", "Too slow").await;
        if failures < 3 {
            work.run_until(|step| matches!(step, Step::Back { .. }))
                .await;
            let counted = i64::from(failures);
            assert_eq!(
                work.number("select failures::bigint from issue").await,
                counted
            );
        }
    }
    work.until_asked().await;
    work.answer("go on", "SECRET").await;
    for name in ["change", "history"] {
        let path = format!("/api/issues/{}/{name}", work.issue);
        let (_, page): (_, Value) = get(&pool, &path).await;
        let page = page.to_string();
        assert!(page.contains("go on"), "{page}");
        assert!(!page.contains("SECRET"), "{page}");
    }
}
