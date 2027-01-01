//! The questions that wait for a person, in all issues.

use std::{collections::BTreeSet, mem};

use api::{
    changes::ChangeDetails,
    decisions::{DecisionState, OpenDecision, OpenDecisions, Topic},
    times::Timestamp,
};
use axum::http::StatusCode;
use kernel::{actors::Caller, ids::PersonId, issues::IssueState, steps::Step};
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

/// What waits for the person. The list and the page of the issue must say the same.
async fn on_both_pages(work: &Work, person: PersonId, login: &str) -> Vec<Uuid> {
    let (_, list): (_, OpenDecisions) = get_as(&work.pool, person, "/api/decisions").await;
    let list: Vec<_> = list.items.iter().map(|one| one.id).collect();
    let path = format!("/api/issues/{}/change", work.issue);
    let (_, change): (_, ChangeDetails) = get_as(&work.pool, person, &path).await;
    let page: Vec<_> = change
        .decisions
        .into_iter()
        .filter(|one| matches!(&one.state, DecisionState::Open { asked } if asked == login))
        .map(|one| one.id)
        .collect();
    assert_eq!(list, page);
    list
}

#[sqlx::test]
async fn the_questions_of_all_issues_are_in_one_list(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    assert_eq!(waiting(&pool).await, []);
    let (older, goal) = (work.issue, work.goal);
    work.approve_goal().await;
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let words = Words::parse(goal_text()).unwrap();
    work.goal = goals
        .create(&work.product.name, &words)
        .await
        .unwrap()
        .number;
    // Both ask about the same goal.
    work.issue = work.another_issue().await;
    let newer = work.issue;
    work.until_asked().await;
    work.issue = work.another_issue().await;
    let asked_goal = mem::replace(&mut work.goal, goal);
    // The older issue asks last.
    work.issue = older;
    work.until_help_is_asked().await;

    let list = waiting(&pool).await;
    assert_eq!(
        topics(&list),
        [(Topic::Goal, newer.get()), (Topic::Question, older.get())]
    );
    let asked_for: Vec<_> = list.iter().map(|one| one.goal).collect();
    assert_eq!(asked_for, [Some(asked_goal.get()), None]);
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
        asked.extend(on_both_pages(&work, work.ada, "ada").await);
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
    assert_eq!(on_both_pages(&work, work.ada, "ada").await.len(), 1);
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let mut text = goal_text();
    text.criteria = vec![criterion(2, "It folds everything")];
    let words = Words::parse(text).unwrap();
    goals
        .edit(work.goal, EditNumber::new(1), words)
        .await
        .unwrap();
    assert_eq!(
        on_both_pages(&work, work.ada, "ada").await,
        Vec::<Uuid>::new()
    );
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
    assert_eq!(
        on_both_pages(&work, work.ada, "ada").await,
        Vec::<Uuid>::new()
    );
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
    assert_eq!(on_both_pages(&work, bob, "bob").await.len(), 1);
    assert_eq!(
        on_both_pages(&work, work.ada, "ada").await,
        Vec::<Uuid>::new()
    );
    lose_access(&pool, bob).await;
    assert_eq!(his().await, []);
}
