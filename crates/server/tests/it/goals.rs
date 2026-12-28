use api::goals::{Criterion, GoalEdit, GoalText};
use kernel::{actors::Caller, issues::IssueState, steps::Step};
use server::goals::{GoalError, edit};
use sqlx::PgPool;

use crate::work::{Work, criterion, goal_text};

fn with(edit: i32, change: impl FnOnce(&mut GoalText)) -> GoalEdit {
    let mut text = goal_text();
    change(&mut text);
    GoalEdit { edit, text }
}

#[sqlx::test]
async fn nobody_overwrites_an_edit_that_they_did_not_see(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let ada = Caller::Web(work.ada);
    let new = |why: &str| with(1, |text| why.clone_into(&mut text.why));
    let (first, second) = tokio::join!(
        edit(&pool, ada, work.goal, new("Size")),
        edit(&pool, ada, work.goal, new("Clarity")),
    );
    let (saved, refused) = if first.is_ok() {
        (first, second)
    } else {
        (second, first)
    };
    assert_eq!(saved.unwrap().edit, 2);
    assert!(matches!(refused, Err(GoalError::Outdated)));
}

#[sqlx::test]
async fn an_agent_cannot_change_the_words_that_were_approved(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let new = |revision| {
        with(1, |text| {
            text.criteria = vec![criterion(revision, "It does nothing")];
        })
    };
    let agent = Caller::Geo(work.ada);
    let reworded = edit(&pool, agent, work.goal, new(1)).await;
    assert!(matches!(reworded, Err(GoalError::Reworded(_))));
    let person = edit(&pool, Caller::Web(work.ada), work.goal, new(1)).await;
    assert_eq!(person.unwrap().edit, 2);
    let mut newer = new(3);
    newer.edit = 2;
    edit(&pool, agent, work.goal, newer).await.unwrap();
    let mut older = new(1);
    older.edit = 3;
    let older = edit(&pool, Caller::Web(work.ada), work.goal, older).await;
    assert!(matches!(older, Err(GoalError::WrongRevision(_))));
}

#[sqlx::test]
async fn a_criterion_that_was_gone_comes_back_with_a_new_meaning(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let agent = Caller::Geo(work.ada);
    let other = Criterion {
        id: "prints".to_owned(),
        ..criterion(2, "It prints")
    };
    let without = with(1, |text| text.criteria = vec![other]);
    edit(&pool, agent, work.goal, without).await.unwrap();
    let back = |revision| {
        with(2, |text| {
            text.criteria = vec![criterion(revision, "It does nothing")];
        })
    };
    let approved = edit(&pool, agent, work.goal, back(1)).await;
    assert!(matches!(approved, Err(GoalError::WrongRevision(_))));
    edit(&pool, agent, work.goal, back(3)).await.unwrap();
}

#[sqlx::test]
async fn a_new_meaning_sends_the_issue_back_to_plan(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;
    let new = with(1, |text| text.criteria = vec![criterion(2, "It folds all")]);
    edit(&pool, Caller::Web(work.ada), work.goal, new)
        .await
        .unwrap();
    let step = work.step().await;
    assert!(
        matches!(
            step,
            Step::Back {
                to: IssueState::Plan,
                ..
            }
        ),
        "{step:?}"
    );
}

#[sqlx::test]
async fn a_goal_that_is_not_whole_is_refused(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let twice = vec![criterion(1, "It folds"), criterion(1, "It folds")];
    for new in [
        with(1, |text| " ".clone_into(&mut text.outcome)),
        with(1, |text| text.criteria.clear()),
        with(1, |text| text.criteria = twice),
        with(1, |text| text.criteria = vec![criterion(0, "It folds")]),
    ] {
        let result = edit(&pool, Caller::Web(work.ada), work.goal, new).await;
        assert!(matches!(
            result,
            Err(GoalError::Incomplete | GoalError::Repeated(_) | GoalError::WrongRevision(_))
        ));
    }
}
