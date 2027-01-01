//! The questions that wait for a person, in all issues.

use std::collections::BTreeSet;

use api::{
    changes::ChangeDetails,
    decisions::{DecisionState, OpenDecision, OpenDecisions, Topic},
    times::Timestamp,
};
use axum::http::StatusCode;
use kernel::{actors::Caller, issues::IssueState, steps::Step};
use server::{
    goals::{EditNumber, Goals, Words},
    issues::Issues,
};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{get, get_as, lose_access, member},
    work::{Work, criterion, goal_text, reason, service},
};

async fn waiting(pool: &PgPool) -> Vec<OpenDecision> {
    let (status, list): (_, OpenDecisions) = get(pool, "/api/decisions").await;
    assert_eq!(status, StatusCode::OK);
    list.items
}

fn topics(list: &[OpenDecision]) -> Vec<(Topic, i32)> {
    list.iter()
        .map(|one| (one.topic, one.issue.number))
        .collect()
}

/// What the page of the issue says that waits for ada.
async fn on_the_page(work: &Work) -> Vec<Uuid> {
    let path = format!("/api/issues/{}/change", work.issue);
    let (_, change): (_, ChangeDetails) = get(&work.pool, &path).await;
    change
        .decisions
        .into_iter()
        .filter(|one| matches!(&one.state, DecisionState::Open { asked } if asked == "ada"))
        .map(|one| one.id)
        .collect()
}

#[sqlx::test]
async fn the_questions_of_all_issues_are_in_one_list(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    assert_eq!(waiting(&pool).await, []);
    let first = work.issue.get();
    work.approve_goal().await;
    work.until_help_is_asked().await;
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let words = Words::parse(goal_text()).unwrap();
    work.goal = goals
        .create(&work.product.name, &words)
        .await
        .unwrap()
        .number;
    // Both ask about the same goal.
    work.issue = work.another_issue().await;
    let second = work.issue.get();
    work.until_asked().await;
    work.issue = work.another_issue().await;

    let list = waiting(&pool).await;
    assert_eq!(
        topics(&list),
        [(Topic::Question, first), (Topic::Goal, second)]
    );
    let asked_for: Vec<_> = list.iter().map(|one| one.goal).collect();
    assert_eq!(asked_for, [None, Some(work.goal.get())]);
    let [Timestamp(old), Timestamp(new)] = [&list[0].asked_at, &list[1].asked_at];
    assert!(old < new);
}

/// The list and the page of the issue never disagree, in no step of an issue.
#[sqlx::test]
async fn the_list_says_what_the_page_says(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let mut asked = BTreeSet::new();
    loop {
        let step = work.take().await.unwrap();
        let list: Vec<_> = waiting(&pool).await.iter().map(|one| one.id).collect();
        assert_eq!(list, on_the_page(&work).await, "after {step:?}");
        asked.extend(list);
        work.follow(&step).await;
        if step == Step::Advance(IssueState::Closed) {
            break;
        }
    }
    assert!(asked.len() > 1);
    assert_eq!(waiting(&pool).await, []);
}

#[sqlx::test]
async fn a_question_about_older_words_waits_for_nobody(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    assert_eq!(waiting(&pool).await.len(), 1);
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let mut text = goal_text();
    text.criteria = vec![criterion(2, "It folds everything")];
    let words = Words::parse(text).unwrap();
    goals
        .edit(work.goal, EditNumber::new(1), words)
        .await
        .unwrap();
    assert_eq!(waiting(&pool).await, []);
}

#[sqlx::test]
async fn a_closed_issue_asks_nobody(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("No use"))
        .await
        .unwrap();
    assert_eq!(waiting(&pool).await, []);
}

#[sqlx::test]
async fn a_person_sees_only_their_own_questions(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.approve_goal().await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    work.until_help_is_asked().await;
    let his = async || {
        let (_, list): (_, OpenDecisions) = get_as(&pool, bob, "/api/decisions").await;
        list.items
    };
    assert_eq!(topics(&his().await), [(Topic::Question, work.issue.get())]);
    assert_eq!(waiting(&pool).await, []);
    lose_access(&pool, bob).await;
    assert_eq!(his().await, []);
}
