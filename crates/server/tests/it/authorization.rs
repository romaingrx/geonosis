use api::{
    errors::{ErrorBody, ErrorCode},
    issues::Issue,
    pages::Page,
    runs::RunResult,
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    approvals::Version,
    authorization::{Action, Denied, Resource},
    ids::{DecisionId, PersonId, RunId},
    products::ProductName,
    runs::Job,
    steps::Step,
};
use serde_json::json;
use server::{
    claims::{ClaimError, Claims},
    decisions::{Choice, DecisionError, Decisions, NewAnswer},
    goals::{EditNumber, GoalError, Goals, Words},
    history::Change,
    issues::{DropError, Issues},
    people,
    runs::HandInError,
};
use sqlx::{PgPool, types::Uuid};
use tokio::time::{Duration, timeout};

use crate::{
    client::{ada, enroll, get, get_as, json_post, key, member, send},
    limits::until_a_query_waits,
    work::{Work, built, goal_text, reason, service},
};

async fn leave(pool: &PgPool, person: PersonId) {
    sqlx::query("delete from member where person_id = $1")
        .bind(key(person))
        .execute(pool)
        .await
        .unwrap();
}

#[sqlx::test]
async fn a_role_taken_away_while_the_change_waited_does_not_count(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let mut other = pool.begin().await.unwrap();
    sqlx::query("select id from issue for no key update")
        .execute(&mut *other)
        .await
        .unwrap();
    let issues: Issues = service(&pool, Caller::Web(bob));
    let (product, issue) = (work.product.clone(), work.issue);
    let waiting =
        tokio::spawn(async move { issues.drop(&product, issue, &reason("No use")).await });
    until_a_query_waits(&pool).await;
    // A change that asked before it waited would hold the role.
    let left = timeout(Duration::from_secs(10), leave(&pool, bob)).await;
    left.unwrap();
    other.commit().await.unwrap();

    let dropped = waiting.await.unwrap();
    assert!(
        matches!(dropped, Err(DropError::NotFound(_))),
        "{dropped:?}"
    );
    let open = "select count(*) from issue where state <> 'closed'";
    assert_eq!(work.number(open).await, 1);
}

#[sqlx::test]
async fn a_role_cannot_be_taken_away_before_an_authorized_change_ends(pool: PgPool) {
    let ada = ada(&pool).await;
    let bob = member(&pool, "bob").await;
    let product = ProductName::parse("poggle").unwrap();
    for (person, removal) in [
        (ada, "update person set is_admin = false where id = $1"),
        (bob, "delete from member where person_id = $1"),
    ] {
        let change = Change::begin(&pool, Caller::Geo(person)).await.unwrap();
        let authorized = change.authorize(Action::WriteIssue, Resource::product(&product));
        let authorized = authorized.await.unwrap();
        let removing = tokio::spawn({
            let pool = pool.clone();
            async move {
                let removal = sqlx::query(removal).bind(key(person));
                removal.execute(&pool).await
            }
        });
        until_a_query_waits(&pool).await;
        drop(authorized);
        removing.await.unwrap().unwrap();
    }
}

#[sqlx::test]
async fn a_hidden_issue_looks_like_one_that_does_not_exist(pool: PgPool) {
    let eve = enroll(&pool, "eve").await;
    let unknown: (_, ErrorBody) = get_as(&pool, eve, "/api/issues/1").await;
    assert_eq!(unknown.1.code, ErrorCode::IssueNotFound);

    let work = Work::new(pool.clone()).await;
    assert_eq!(work.issue.get(), 1);
    let hidden: (_, ErrorBody) = get_as(&pool, eve, "/api/issues/1").await;
    assert_eq!(hidden, unknown);
    let (_, nothing): (_, Page<Issue>) = get_as(&pool, eve, "/api/issues").await;
    assert_eq!(nothing.items.len(), 0);

    let bob = member(&pool, "bob").await;
    let (status, _): (_, Issue) = get_as(&pool, bob, "/api/issues/1").await;
    assert_eq!(status, StatusCode::OK);
    let (_, list): (_, Page<Issue>) = get(&pool, "/api/issues").await;
    assert_eq!(list.items.len(), 1);

    let create = async |product: &str| -> (StatusCode, ErrorBody) {
        let app = server::people_app(pool.clone(), eve);
        let body = json!({"product": product, "title": "Fold constants"});
        send(app, json_post("/api/issues", &body)).await
    };
    let refused = create("poggle").await;
    assert_eq!(refused.0, StatusCode::FORBIDDEN);
    assert_eq!(refused, create("unknown").await);
}

#[sqlx::test]
async fn a_write_to_something_hidden_says_that_it_does_not_exist(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| matches!(step, Step::Start(Job::WriteChecks { .. })))
        .await;
    let (decision,): (Uuid,) = sqlx::query_as("select id from decision limit 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    let closed = work.another_issue().await;
    let hers: Issues = service(&pool, Caller::Web(work.ada));
    hers.drop(&work.product, closed, &reason("No use"))
        .await
        .unwrap();
    work.issue = work.another_issue().await;
    work.until_claimable().await;
    let ada: Claims = service(&pool, Caller::Geo(work.ada));
    let run = ada
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await
        .unwrap();

    let eve = enroll(&pool, "eve").await;
    let (web, geo) = (Caller::Web(eve), Caller::Geo(eve));
    let goals: Goals = service(&pool, web);
    let words = Words::parse(goal_text()).unwrap();
    let edited = goals.edit(work.goal, EditNumber::new(9), words).await;
    assert!(matches!(edited, Err(GoalError::NotFound(_))), "{edited:?}");

    let created = goals
        .create(&work.product.name, &Words::parse(goal_text()).unwrap())
        .await;
    assert!(
        matches!(created, Err(GoalError::NotAllowed(Denied::Hidden))),
        "{created:?}"
    );

    let issues: Issues = service(&pool, web);
    let dropped = issues.drop(&work.product, closed, &reason("No use")).await;
    assert!(
        matches!(dropped, Err(DropError::NotFound(_))),
        "{dropped:?}"
    );

    let answer = NewAnswer {
        version: Version::new("old".to_owned()),
        choice: Choice::yes(),
        reason: reason("Good"),
    };
    let decisions: Decisions = service(&pool, web);
    let decision = DecisionId::new(decision.as_u128());
    let answered = decisions.answer(decision, &answer).await;
    assert!(
        matches!(answered, Err(DecisionError::NotFound)),
        "{answered:?}"
    );

    let (name, why) = (&work.product.name, reason("Look"));
    for paused in [
        decisions.pause(name, &why).await,
        decisions.resume(name, &why).await,
    ] {
        assert!(
            matches!(paused, Err(DecisionError::NotAllowed(Denied::Hidden))),
            "{paused:?}"
        );
    }

    let claims: Claims = service(&pool, geo);
    let claimed = claims
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await;
    assert!(
        matches!(claimed, Err(ClaimError::IssueNotFound(_))),
        "{claimed:?}"
    );
    let released = claims.release(&work.product, work.issue).await;
    assert!(
        matches!(released, Err(ClaimError::IssueNotFound(_))),
        "{released:?}"
    );
    let renewed = claims.renew(&work.product, run, work.now).await;
    assert!(matches!(renewed, Err(ClaimError::NotHeld)), "{renewed:?}");
    let handed_in = work.hand_in(geo, run, built(50)).await;
    assert!(
        matches!(handed_in, Err(HandInError::NotFound)),
        "{handed_in:?}"
    );
}

#[sqlx::test]
async fn an_agent_cannot_pause_resume_or_drop(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    for agent in [Caller::Geo(work.ada), Caller::Run(run)] {
        let decisions: Decisions = service(&pool, agent);
        let (name, why) = (&work.product.name, reason("Look"));
        for refused in [
            decisions.pause(name, &why).await,
            decisions.resume(name, &why).await,
        ] {
            assert!(
                matches!(refused, Err(DecisionError::NotAllowed(Denied::Refused))),
                "{refused:?}"
            );
        }
        let issues: Issues = service(&pool, agent);
        let dropped = issues.drop(&work.product, work.issue, &why).await;
        assert!(
            matches!(dropped, Err(DropError::NotAllowed(Denied::Refused))),
            "{dropped:?}"
        );
    }
}

#[sqlx::test]
async fn a_run_cannot_touch_another_issue(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let first = work.until_running(|job| *job == Job::Plan).await;
    work.issue = work.another_issue().await;
    let second = work.until_running(|job| *job == Job::Plan).await;
    let result = work.hand_in(Caller::Run(first), second, work.planned());
    let result = result.await;
    assert!(
        matches!(result, Err(HandInError::NotAllowed(Denied::Refused))),
        "{result:?}"
    );
}

#[sqlx::test]
async fn a_run_ends_with_the_role_of_its_person(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    leave(&pool, bob).await;
    let result = work.hand_in(Caller::Run(run), run, work.planned()).await;
    assert!(matches!(result, Err(HandInError::NotFound)), "{result:?}");
    people::make_admin(&pool, bob).await.unwrap();
    work.hand_in(Caller::Run(run), run, work.planned())
        .await
        .unwrap();
}

#[sqlx::test]
async fn a_live_check_without_an_issue_can_hand_in(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let run: Uuid = sqlx::query_scalar(
        "insert into run (product, job, place, app_id, person_id, core_version, expires_at)
        select 'poggle', 'live_check', 'pod', app.id, $1, '1', now() + interval '1 hour'
        from app limit 1 returning id",
    )
    .bind(key(work.ada))
    .fetch_one(&pool)
    .await
    .unwrap();
    let run = RunId::new(run.as_u128());
    work.hand_in(Caller::Run(run), run, RunResult::Passed)
        .await
        .unwrap();
}
