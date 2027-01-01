//! Core on a real Postgres: what it saves, and what happens when it stops halfway.

use std::mem;

use api::goals::GoalText;
use kernel::{
    actors::Caller,
    issues::IssueState,
    repos::Commits,
    runs::{Cause, Job, Moment, Outcome},
    steps::{Seen, Step},
};
use serde_json::json;
use server::{
    decisions::Decisions,
    goals::{EditNumber, Goals, Words},
    issues::Issues,
    steps::take,
};
use sqlx::{PgPool, types::Uuid};
use tokio::task::JoinSet;

use crate::{
    client::{key, lose_access, member},
    history::facts,
    work::{Work, commit, criterion, failed_checks, goal_text, reason, repo, service},
};

const CLOSED: Step = Step::Advance(IssueState::Closed);

/// Everything that is saved, as text.
const EVERYTHING: &str = "select concat(
    (select string_agg(issue::text, ',' order by id) from issue),
    (select string_agg(run::text, ',' order by id) from run),
    (select string_agg(decision::text, ',' order by id) from decision),
    (select count(*) from event))";

async fn everything(pool: &PgPool) -> String {
    sqlx::query_scalar(EVERYTHING)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn an_issue_goes_from_one_line_to_closed(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.run_until(|step| *step == CLOSED).await;
    let landed = work
        .number("select count(*) from run where job = 'land' and outcome = 'passed'")
        .await;
    assert_eq!(landed, 1);
    let open = work
        .number("select count(*) from run where status <> 'ended'")
        .await;
    assert_eq!(open, 0);
}

#[sqlx::test]
async fn a_step_that_cannot_save_its_history_changes_nothing(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    sqlx::raw_sql(
        "create function stop() returns trigger language plpgsql
            as $$ begin raise 'core stopped here'; end $$;
        create trigger stop before insert on event execute function stop();
        alter table event disable trigger stop",
    )
    .execute(&pool)
    .await
    .unwrap();
    let mut stopped = 0_u8;
    loop {
        let before = everything(&pool).await;
        sqlx::raw_sql("alter table event enable trigger stop")
            .execute(&pool)
            .await
            .unwrap();
        let result = work.take().await;
        sqlx::raw_sql("alter table event disable trigger stop")
            .execute(&pool)
            .await
            .unwrap();
        assert_eq!(everything(&pool).await, before);
        if result.is_err() {
            stopped = stopped.saturating_add(1);
        }
        // The same step comes out after the restart.
        let again = work.step().await;
        if let Ok(step) = result {
            assert_eq!(step, again);
        }
        if again == CLOSED {
            break;
        }
    }
    assert!(stopped > 20, "it only stopped {stopped} times");
}

#[sqlx::test]
async fn a_launch_comes_out_again_until_it_is_seen(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.run_until(|step| matches!(step, Step::Start(_))).await;
    let launch = work.take().await.unwrap();
    assert!(matches!(launch, Step::Launch(_)), "{launch:?}");
    assert_eq!(work.take().await.unwrap(), launch);
    assert_eq!(work.number("select count(*) from run").await, 1);
}

#[sqlx::test]
async fn a_plan_waits_until_main_is_known(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let main = mem::take(&mut work.main);
    while work.step().await != Step::Wait {}
    assert_eq!(work.number("select count(*) from run").await, 0);
    work.main = main;
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn two_cores_at_once_start_a_job_once(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.approve_goal().await;
    let mut cores = JoinSet::new();
    for _ in 0..8_u8 {
        let (db, product, sight) = (work.pool.clone(), work.product.clone(), work.sight());
        let issue = work.issue;
        cores.spawn(async move { take(&db, &product, issue, sight).await.unwrap() });
    }
    let steps = cores.join_all().await;
    let started = steps.iter().filter(|step| matches!(step, Step::Start(_)));
    assert_eq!(started.count(), 1, "{steps:?}");
    assert_eq!(work.number("select count(*) from run").await, 1);
}

#[sqlx::test]
async fn a_lost_pod_means_a_new_run(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let lost = work.until_running(|job| *job == Job::Plan).await;
    work.seen.remove(&lost);
    assert!(matches!(work.step().await, Step::End(run, Outcome::Broken(_)) if run == lost));
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn a_job_that_breaks_off_starts_again_until_its_owner_is_asked(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_broken_off(|job| matches!(job, Job::Build { .. }))
        .await;
    let broken = "select count(*) from run where job = 'build' and cause = 'broke_off'";
    assert_eq!(work.number(broken).await, 3);
    let went_back = "select count(*) from event where type = 'issue.went_back'";
    assert_eq!(work.number(went_back).await, 0);
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    work.say_yes().await;
    work.run_until(|step| *step == CLOSED).await;
}

#[sqlx::test]
async fn a_paused_product_starts_nothing_until_it_goes_on(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.approve_goal().await;
    let decisions: Decisions = service(&pool, Caller::Web(work.ada));
    let (name, look) = (work.product.name.clone(), reason("Look"));
    decisions.pause(&name, &look).await.unwrap();
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    decisions.resume(&name, &look).await.unwrap();
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn only_one_issue_lands_in_a_repo_at_a_time(pool: PgPool) {
    let mut first = Work::new(pool.clone()).await;
    let issue = first.another_issue().await;
    let is_landing = |step: &Step| matches!(step, Step::Start(Job::Land(_)));
    first.run_until(is_landing).await;

    let mut second = Work::new(pool).await;
    second.issue = issue;
    second
        .run_until(|step| *step == Step::Advance(IssueState::Ship))
        .await;
    while second.step().await != Step::Wait {}
    assert_eq!(second.step().await, Step::Wait);

    first.run_until(|step| *step == CLOSED).await;
    second.main = first.main.clone();
    second.run_until(|step| *step == CLOSED).await;
}

#[sqlx::test]
async fn an_issue_can_be_dropped_until_it_lands(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let person: Issues = service(&pool, Caller::Web(work.ada));
    let agent: Issues = service(&pool, Caller::Geo(work.ada));
    let no_use = reason("No use");
    agent
        .drop(&work.product, work.issue, &no_use)
        .await
        .unwrap_err();
    person
        .drop(&work.product, work.issue, &no_use)
        .await
        .unwrap();
    assert_eq!(work.seen[&run], Seen::Running);
    assert_eq!(work.step().await, Step::End(run, Outcome::Stopped));
    assert_eq!(work.step().await, Step::Remove(run));

    work.issue = work.another_issue().await;
    work.run_until(|step| matches!(step, Step::Start(Job::Land(_))))
        .await;
    person
        .drop(&work.product, work.issue, &no_use)
        .await
        .unwrap_err();
}

#[sqlx::test]
async fn an_issue_whose_owner_lost_access_starts_again_for_the_owner_of_the_product(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    lose_access(&pool, bob).await;

    assert_eq!(work.step().await, Step::End(run, Outcome::Stopped));
    assert_eq!(work.step().await, Step::GiveTo(work.ada));
    assert_eq!(work.step().await, Step::Remove(run));
    assert_eq!(work.step().await, Step::Start(Job::Plan));
    let worker: Uuid = sqlx::query_scalar("select person_id from run order by id desc limit 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(worker, key(work.ada));
    work.run_until(|step| *step == CLOSED).await;
    let reassigned = "select count(*) from event where type = 'issue.reassigned'";
    assert_eq!(work.number(reassigned).await, 1);
}

#[sqlx::test]
async fn the_next_owner_gets_the_open_question(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    work.until_help_is_asked().await;
    lose_access(&pool, bob).await;

    assert_eq!(work.step().await, Step::GiveTo(work.ada));
    let asked: Vec<Uuid> = sqlx::query_scalar(
        "select asked_id from decision where answer is null and subject = 'question'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(asked, [key(work.ada)]);
    work.say_yes().await;
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn the_next_owner_says_who_was_wrong(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    let run = work
        .until_running(|job| matches!(job, Job::Check { .. }))
        .await;
    work.hand_in(Caller::Run(run), run, failed_checks())
        .await
        .unwrap();
    work.until_asked().await;
    lose_access(&pool, bob).await;
    work.run_until(|step| matches!(step, Step::GiveTo(_))).await;
    let asked: Vec<Uuid> =
        sqlx::query_scalar("select asked_id from decision where subject = 'failed_check'")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(asked, [key(work.ada)]);
}

#[sqlx::test]
async fn an_issue_waits_when_nobody_can_take_it(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    work.product.owner = bob;
    let run = work.until_running(|job| *job == Job::Plan).await;
    lose_access(&pool, bob).await;
    assert_eq!(work.step().await, Step::End(run, Outcome::Stopped));
    assert_eq!(work.step().await, Step::Remove(run));
    assert_eq!(work.take().await.unwrap(), Step::Wait);

    member(&pool, "bob").await;
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}

#[sqlx::test]
async fn a_run_ends_at_the_time_limit_of_its_job(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let started = work.now;
    let build = Job::Build {
        base: Commits::from([(repo(), commit(1))]),
        start: Commits::from([(repo(), commit(1))]),
    };
    let run = work.until_running(|job| *job == build).await;
    let limit = started.plus(build.facts().time_limit);
    work.now = Moment(limit.0.saturating_sub(1));
    assert!(!matches!(work.take().await.unwrap(), Step::End(..)));
    work.now = limit;
    let late = Outcome::Broken(Cause::TimedOut);
    assert_eq!(work.take().await.unwrap(), Step::End(run, late));
}

#[sqlx::test]
async fn nobody_is_asked_the_same_twice(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_asked().await;
    assert_eq!(work.take().await.unwrap(), Step::Wait);
}

#[sqlx::test]
async fn the_history_names_both_states_and_none_of_the_words(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let new = Words::parse(GoalText {
        criteria: vec![criterion(2, "It folds all")],
        ..goal_text()
    });
    goals
        .edit(work.goal, EditNumber::FIRST, new.unwrap())
        .await
        .unwrap();
    work.step().await;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Nobody wants it"))
        .await
        .unwrap();

    let moved: Vec<_> = facts(&pool, &format!("issue/{}", work.issue))
        .await
        .into_iter()
        .filter(|(_, data)| data.get("state").is_some())
        .collect();
    let states = |from: &str, to: &str| json!({"from": from, "to": to});
    assert_eq!(
        moved,
        [
            (
                "issue.advanced".to_owned(),
                json!({"state": states("plan", "build")})
            ),
            (
                "issue.went_back".to_owned(),
                json!({"state": states("build", "plan"), "failed": false})
            ),
            (
                "issue.dropped".to_owned(),
                json!({"state": states("plan", "closed")})
            ),
        ]
    );

    let history: String = sqlx::query_scalar("select string_agg(event::text, ' ') from event")
        .fetch_one(&pool)
        .await
        .unwrap();
    // The title, the goal, what a run said, and the reasons for an answer and for the end.
    for words in [
        "Fold constants",
        "Constants are folded",
        "It folds",
        "Done",
        "Good",
        "Nobody wants it",
    ] {
        assert!(!history.contains(words), "{words}");
    }
}

#[sqlx::test]
async fn another_issue_lands_in_the_repo_after_failed_checks(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let other = work.another_issue().await;
    work.fail_landing("test").await;
    let failed = mem::replace(&mut work.issue, other);
    work.run_until(|step| *step == CLOSED).await;

    work.issue = failed;
    work.main.insert(repo(), commit(99));
    work.run_until(|step| matches!(step, Step::Back { .. }))
        .await;
    let counts = "select count(*) from issue where state = 'build' and failures = 1";
    assert_eq!(work.number(counts).await, 1);
}
