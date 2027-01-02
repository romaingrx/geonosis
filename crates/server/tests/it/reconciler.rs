//! Core at work by itself, on a real Postgres and with a fake outside.

use std::{collections::BTreeSet, num::NonZeroU32, pin::pin, time::Duration};

use kernel::{
    actors::Caller,
    products::ProductName,
    repos::{Commits, Difference, Edit},
    runs::Job,
};
use server::{
    decisions::Decisions,
    issues::Issues,
    reconciler::{Pace, PodState},
};
use sqlx::PgPool;
use tokio::{
    select,
    time::{sleep, timeout},
};

use crate::{
    outside::{Outside, PACE, Trouble},
    work::{self, Work, commit, planned, reason, repo, service},
};

/// Whether every issue is closed.
const CLOSED: &str = "select count(*) from (select 1) one
    where not exists(select from issue where state <> 'closed')";
const RUNS: &str = "select count(*) from run";
const PLANS: &str = "select count(*) from run where job = 'plan'";
const NOT_PASSED: &str = "select count(*) from run where outcome is distinct from 'passed'";

/// Core works until this is true, and nobody else does anything.
async fn until(work: &Work, outside: &Outside, is_true: impl Fn() -> bool + Send) {
    select! {
        _ = outside.core(work, PACE).run() => {}
        () = wait_for(is_true) => {}
    }
}

async fn wait_for(is_true: impl Fn() -> bool + Send) {
    while !is_true() {
        sleep(PACE.rest).await;
    }
}

/// Lets core work for a moment in which nothing should happen.
async fn for_a_moment(work: &Work, outside: &Outside) {
    drop(timeout(Duration::from_millis(200), outside.core(work, PACE).run()).await);
}

async fn until_closed(work: &mut Work, outside: &Outside) {
    work_until(work, outside, PACE, CLOSED).await;
}

/// Core, agents and people work until this query counts something. When core stops, it
/// starts again.
async fn work_until(work: &mut Work, outside: &Outside, pace: Pace, is_done: &'static str) {
    let core = outside.core(work, pace);
    let mut done = pin!(outside.live(work, is_done));
    loop {
        select! {
            _ = core.clone().run() => {}
            () = outside.stopped() => {}
            () = &mut done => break,
        }
    }
}

#[sqlx::test]
async fn an_issue_goes_from_one_line_to_closed_by_itself(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let outside = Outside::new(Trouble::None);
    until_closed(&mut work, &outside).await;
    assert_eq!(outside.world().landed.len(), 1);
    assert_eq!(work.number(NOT_PASSED).await, 0);
    until(&work, &outside, || outside.world().pods.is_empty()).await;
}

#[sqlx::test]
async fn a_build_that_always_breaks_needs_a_person(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let outside = Outside::new(Trouble::BuildsBreak);
    let is_asked = "select count(*) from decision where subject = 'question'";
    work_until(&mut work, &outside, PACE, is_asked).await;
    let lost = "select count(*) from run where job = 'build' and cause = 'lost'";
    assert_eq!(work.number(lost).await, 3);
}

#[sqlx::test]
async fn a_change_is_put_on_top_of_the_newest_main(pool: PgPool) {
    const BUILT: &str = "select count(*) from run where job = 'build' and outcome = 'passed'";
    let mut work = Work::new(pool).await;
    let outside = Outside::new(Trouble::None);
    work_until(&mut work, &outside, PACE, BUILT).await;
    let moved = Commits::from([(repo(), commit(99))]);
    outside.world().main.clone_from(&moved);
    until_closed(&mut work, &outside).await;

    let combined = outside.world().combined.clone();
    let [(change, onto)] = combined.as_slice() else {
        panic!("it combined {combined:?}");
    };
    let from_start =
        |edit: &Edit| matches!(edit, Edit::Apply(Difference { base, .. }) if *base == commit(1));
    assert!(
        matches!(change.as_slice(), [edit] if from_start(edit)),
        "{change:?}"
    );
    assert_eq!(onto, &moved);
    assert_eq!(outside.world().landed.len(), 1);
}

#[sqlx::test]
async fn core_can_stop_at_every_call_outside(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let outside = Outside::new(Trouble::Stops);
    until_closed(&mut work, &outside).await;
    let stops = outside.number_of_stops();
    assert!(stops > 30, "it only stopped {stops} times");

    assert_eq!(outside.world().landed.len(), 1);
    let started = outside.world().started.clone();
    let once: BTreeSet<_> = started.iter().collect();
    assert_eq!(once.len(), started.len(), "no run starts twice");
    let started = i64::try_from(started.len()).unwrap();
    assert_eq!(work.number(RUNS).await, started);
    assert_eq!(work.number(NOT_PASSED).await, 0, "no work was lost");
}

#[sqlx::test]
async fn nothing_starts_while_a_question_is_open(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.approve_goal().await;
    let outside = Outside::new(Trouble::None);
    until(&work, &outside, || !outside.world().pods.is_empty()).await;
    let run = *outside.world().pods.keys().next().unwrap();
    let caller = Caller::Run(run);
    work.ask(caller, run, "Which operators?").await.unwrap();
    for_a_moment(&work, &outside).await;
    assert!(outside.world().pods.contains_key(&run), "it goes on");

    work.hand_in(caller, run, planned()).await.unwrap();
    until(&work, &outside, || outside.world().pods.is_empty()).await;
    for_a_moment(&work, &outside).await;
    assert!(outside.world().pods.is_empty());
    assert_eq!(work.number(RUNS).await, 1);

    until_closed(&mut work, &outside).await;
    assert_eq!(work.number(PLANS).await, 2);
}

#[sqlx::test]
async fn one_run_starts_after_an_answer_wherever_core_stops(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let caller = Caller::Run(run);
    work.ask(caller, run, "Which operators?").await.unwrap();
    work.hand_in(caller, run, planned()).await.unwrap();

    let outside = Outside::new(Trouble::Stops);
    until_closed(&mut work, &outside).await;
    assert_eq!(work.number(PLANS).await, 2, "one before and one after it");
    let started = outside.world().started.clone();
    let once: BTreeSet<_> = started.iter().collect();
    assert_eq!(once.len(), started.len(), "no run starts twice");
    assert_eq!(work.number(NOT_PASSED).await, 0, "no work was lost");
}

#[sqlx::test]
async fn failed_checks_are_one_event_when_core_stops_at_every_call(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let outside = Outside::new(Trouble::Stops);
    outside.world().fails_checks = true;
    until_closed(&mut work, &outside).await;
    assert_eq!(outside.world().landed.len(), 1);
    for once in [
        "select count(*) from run where job = 'land' and outcome = 'failed' and summary = 'test'",
        "select count(*) from event where type = 'issue.set_back'",
        "select count(*) from issue where failures = 1",
    ] {
        assert_eq!(work.number(once).await, 1, "{once}");
    }
}

#[sqlx::test]
async fn nothing_counts_as_lost_while_the_pods_do_not_answer(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.approve_goal().await;
    let outside = Outside::new(Trouble::None);
    until(&work, &outside, || !outside.world().pods.is_empty()).await;
    outside.world().trouble = Trouble::PodsAreDown;
    let events = work.number("select count(*) from event").await;
    for_a_moment(&work, &outside).await;
    assert_eq!(work.number("select count(*) from event").await, events);

    outside.world().trouble = Trouble::None;
    until_closed(&mut work, &outside).await;
    assert_eq!(work.number(NOT_PASSED).await, 0);
}

#[sqlx::test]
async fn a_landing_waits_while_the_code_host_does_not_answer(pool: PgPool) {
    a_landing_waits(pool, Trouble::DownAfterLanding).await;
}

#[sqlx::test]
async fn a_landing_waits_while_core_cannot_see_its_run(pool: PgPool) {
    a_landing_waits(pool, Trouble::BlindAfterLanding).await;
}

async fn a_landing_waits(pool: PgPool, trouble: Trouble) {
    const OPEN: &str = "select count(*) from run where job = 'land' and status <> 'ended'";
    let mut work = Work::new(pool).await;
    let outside = Outside::new(trouble);
    work_until(&mut work, &outside, PACE, OPEN).await;
    for_a_moment(&work, &outside).await;
    assert_eq!(work.number(OPEN).await, 1);

    outside.world().trouble = Trouble::None;
    until_closed(&mut work, &outside).await;
    assert_eq!(outside.world().landed.len(), 1);
    assert_eq!(work.number(NOT_PASSED).await, 0);
}

#[sqlx::test]
async fn a_pause_right_before_a_landing_stops_it(pool: PgPool) {
    const PAUSED: &str = "select count(*) from decision where subject = 'pause'";
    let mut work = Work::new(pool.clone()).await;
    let product = Box::new(work.product.clone());
    let pause = Trouble::PauseBeforeLanding(pool.clone(), work.ada, product);
    let outside = Outside::new(pause);
    work_until(&mut work, &outside, PACE, PAUSED).await;
    for_a_moment(&work, &outside).await;
    assert!(outside.world().code.is_empty(), "nothing was sent");

    let decisions: Decisions = service(&pool, Caller::Web(work.ada));
    decisions
        .resume(&work.product.name, &reason("Go on"))
        .await
        .unwrap();
    until_closed(&mut work, &outside).await;
    assert_eq!(outside.world().landed.len(), 1);
}

#[sqlx::test]
async fn a_second_server_takes_over_when_the_first_one_stops(pool: PgPool) {
    let mut work = Work::new(pool).await;
    // Each sees a world of its own, which shows whether it looks.
    let (first, second) = (Outside::new(Trouble::None), Outside::new(Trouble::None));
    {
        let mut one = pin!(first.core(&work, PACE).run());
        select! {
            _ = &mut one => {}
            () = wait_for(|| first.world().looks > 5) => {}
        }
        select! {
            _ = &mut one => {}
            () = for_a_moment(&work, &second) => {}
        }
    }
    assert_eq!(second.world().looks, 0);
    let pods = first.world().pods.clone();
    second.world().pods = pods;
    until_closed(&mut work, &second).await;
    assert_eq!(work.number(NOT_PASSED).await, 0);
}

#[sqlx::test]
async fn core_goes_on_when_it_loses_its_lock(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let outside = Outside::new(Trouble::None);
    let cut = async {
        for _ in 0..5_u8 {
            sleep(Duration::from_millis(100)).await;
            sqlx::query(
                "select pg_terminate_backend(pid) from pg_locks join pg_database on oid = database
                where locktype = 'advisory' and datname = current_database()
                    and pid <> pg_backend_pid()",
            )
            .execute(&pool)
            .await
            .unwrap();
        }
    };
    let core = outside.core(&work, PACE);
    select! {
        _ = core.run() => {}
        () = cut => {}
    }
    until_closed(&mut work, &outside).await;
    assert_eq!(outside.world().landed.len(), 1);
}

#[sqlx::test]
async fn an_issue_that_cannot_start_does_not_hold_up_another_one(pool: PgPool) {
    const ONE_CLOSED: &str = "select count(*) from issue where state = 'closed'";
    let mut work = Work::new(pool).await;
    work.approve_goal().await;
    let outside = Outside::new(Trouble::None);
    until(&work, &outside, || !outside.world().pods.is_empty()).await;
    let run = {
        let mut world = outside.world();
        let (run, _) = world.pods.pop_first().unwrap();
        world.started.clear();
        world.trouble = Trouble::NeverStarts(run);
        run
    };
    // As if core had stopped before the start.
    sqlx::query("update run set status = 'asked', started_at = null")
        .execute(&work.pool)
        .await
        .unwrap();
    work.another_issue().await;
    let pace = Pace {
        call_limit: Duration::from_millis(20),
        ..PACE
    };
    work_until(&mut work, &outside, pace, ONE_CLOSED).await;
    assert!(!outside.world().started.contains(&run));
}

#[sqlx::test]
async fn no_more_runs_work_in_pods_than_the_limit_allows(pool: PgPool) {
    const BOTH_CLOSED: &str = "select count(*) / 2 from issue where state = 'closed'";
    const SIDE_BY_SIDE: &str = "select count(*) from run a join run b
        on a.id <> b.id and a.created_at < b.ended_at and b.created_at < a.ended_at
        where a.place = 'pod' and b.place = 'pod'";
    let mut work = Work::new(pool).await;
    work.another_issue().await;
    let mut outside = Outside::new(Trouble::None);
    outside.run_limit = NonZeroU32::MIN;
    work_until(&mut work, &outside, PACE, BOTH_CLOSED).await;
    assert_eq!(work.number(SIDE_BY_SIDE).await, 0);
    assert_eq!(work.number(NOT_PASSED).await, 0);
}

#[sqlx::test]
async fn an_open_run_of_a_product_without_settings_takes_no_room(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_running(|_| true).await;
    work.product.name = ProductName::parse("shop").unwrap();
    work.save_setup(&work::setup()).await;
    work.issue_of("shop").await;
    let mut outside = Outside::new(Trouble::None);
    outside.run_limit = NonZeroU32::MIN;
    work_until(&mut work, &outside, PACE, "select count(*) - 1 from run").await;
}

#[sqlx::test]
async fn core_rests_when_it_waits_for_others(pool: PgPool) {
    let work = Work::new(pool).await;
    let outside = Outside::new(Trouble::None);
    let pace = Pace {
        rest: Duration::from_secs(60),
        ..PACE
    };
    drop(timeout(Duration::from_secs(1), outside.core(&work, pace).run()).await);
    let looks = outside.world().looks;
    assert!((1..10).contains(&looks), "it looked {looks} times");
}

#[sqlx::test]
async fn the_pod_of_a_dropped_issue_goes_away_at_last(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.approve_goal().await;
    let outside = Outside::new(Trouble::RemoveFails);
    until(&work, &outside, || !outside.world().pods.is_empty()).await;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("No use"))
        .await
        .unwrap();
    assert!(
        outside
            .world()
            .pods
            .values()
            .all(|(_, pod)| *pod == PodState::Running)
    );
    until(&work, &outside, || outside.world().pods.is_empty()).await;
    assert!(matches!(outside.world().trouble, Trouble::None));
}
