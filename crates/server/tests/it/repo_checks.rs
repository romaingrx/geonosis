//! An issue of a product whose changes are proven by the checks of its own repo.

use std::collections::BTreeSet;

use api::{
    changes::{ChangeDetails, ProofKind},
    errors::{ErrorBody, ErrorCode},
    issues::{Issue, IssueSetup},
    maps::MapDifference,
    runs::{Job as WireJob, RunResult},
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    issues::IssueState,
    runs::{Cause, Job, Outcome},
    steps::{Launch, Seen, Step},
};
use serde_json::Value;
use server::documents::VersionNumber;
use sqlx::PgPool;

use crate::{
    assignment::{is_build, is_plan, is_review},
    client::{get, post_as},
    work::{Work, commit, failed_checks, goal_text, repo, repo_checks_setup, setup},
};

const CLOSED: Step = Step::Advance(IssueState::Closed);

const fn is_compare(job: &Job) -> bool {
    matches!(job, Job::Compare { .. })
}

const fn is_landing(job: &Job) -> bool {
    matches!(job, Job::Land(_))
}

async fn change(work: &Work) -> ChangeDetails {
    let path = format!("/api/issues/{}/change", work.issue);
    let (status, change) = get(&work.pool, &path).await;
    assert_eq!(status, StatusCode::OK);
    change
}

async fn questions(work: &Work) -> Vec<String> {
    sqlx::query_scalar("select question from decision where answer is null order by id")
        .fetch_all(&work.pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn an_issue_closes_without_a_run_for_hidden_checks(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    work.run_until(|step| *step == CLOSED).await;
    let change = change(&work).await;
    let jobs: Vec<_> = change.runs.iter().map(|run| run.job).collect();
    for wanted in [WireJob::Plan, WireJob::Build, WireJob::Compare] {
        assert!(jobs.contains(&wanted), "{jobs:?}");
    }
    for hidden in [WireJob::WriteChecks, WireJob::TryChecks, WireJob::Check] {
        assert!(!jobs.contains(&hidden), "{jobs:?}");
    }
    assert!(change.proof.is_some());
    assert_eq!(change.proof_kind, ProofKind::RepoChecks);
    // Nobody ran a check for it here, so nothing may say that it is proven.
    assert!(change.covers.iter().all(|cover| !cover.is_proven));
}

#[sqlx::test]
async fn a_landing_still_names_the_checked_repos_after_a_restart(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    let start = |step: &Step| matches!(step, Step::Start(job) if is_landing(job));
    let Step::Start(Job::Land(asked)) = work.run_until(start).await else {
        panic!("the step is a landing")
    };
    assert_eq!(asked.checked_repos, BTreeSet::from([repo()]));
    let Step::Launch(Launch::Land { landing, .. }) = work.take().await.unwrap() else {
        panic!("a landing comes next")
    };
    assert_eq!(landing, asked);
}

#[sqlx::test]
async fn the_owner_reads_before_the_merge_that_no_hidden_checks_ran(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Ship))
        .await;
    work.until_asked().await;
    assert_eq!(
        questions(&work).await,
        [
            "Can these commits go to main? No hidden checks ran. The checks of the repo run before \
          they land."
        ]
    );
}

#[sqlx::test]
async fn a_builder_knows_who_judges_the_change(pool: PgPool) {
    let hidden = "Checks that you do not see";
    let mut with_hidden = Work::new(pool.clone()).await;
    let checked = with_hidden.until_running(is_build).await;
    let to_checked = with_hidden.prompt(checked).await;
    assert!(to_checked.contains(hidden), "{to_checked}");

    let mut work = Work::with_repo_checks(pool).await;
    let run = work.until_running(is_build).await;
    let prompt = work.prompt(run).await;
    assert!(!prompt.to_lowercase().contains("hidden"), "{prompt}");
    assert!(!prompt.contains(hidden), "{prompt}");
    assert!(
        prompt.contains("Only a reviewer and the checks of the repo judge the change"),
        "{prompt}"
    );
}

#[sqlx::test]
async fn a_map_that_is_not_true_sends_the_change_back_with_the_reason(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    let compare = work.until_running(is_compare).await;
    for wrong in [RunResult::Passed, failed_checks()] {
        let refused = work.hand_in(Caller::Run(compare), compare, wrong).await;
        assert!(refused.is_err(), "{refused:?}");
    }
    work.hand_in(Caller::Run(compare), compare, RunResult::Failed)
        .await
        .unwrap();
    let build = work.until_running(is_build).await;
    let prompt = work.prompt(build).await;
    let why = "# Why the last attempt was not good enough";
    let (_, setback) = prompt.split_once(why).unwrap();
    assert!(setback.contains("> Done"), "{setback}");
    work.run_until(|step| *step == CLOSED).await;
}

#[sqlx::test]
async fn a_map_change_waits_for_its_owner(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    let compare = work.until_running(is_compare).await;
    let map = vec![MapDifference::SafeguardChanged {
        file: "scripts/check.sh".to_owned(),
    }];
    let found = RunResult::Compared { map: map.clone() };
    work.hand_in(Caller::Run(compare), compare, found)
        .await
        .unwrap();
    work.until_asked().await;
    assert_eq!(
        questions(&work).await,
        ["Can this issue change the map of the product?"]
    );
    assert_eq!(change(&work).await.proof.unwrap().map, map);
}

#[sqlx::test]
async fn a_new_interface_needs_a_new_plan(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    let review = work.until_running(is_review).await;
    let plans = "select count(*) from run where job = 'plan'";
    assert_eq!(work.number(plans).await, 1);
    let mut text = goal_text();
    "poggle build --fast".clone_into(&mut text.interface);
    work.edit_goal(VersionNumber::FIRST, text).await;
    work.hand_in(Caller::Run(review), review, RunResult::Passed)
        .await
        .unwrap();
    work.until_running(is_plan).await;
    assert_eq!(work.number(plans).await, 2);
    work.run_until(|step| *step == CLOSED).await;
    let of_goal = "select count(distinct goal_version) from run where job = 'plan'";
    assert_eq!(work.number(of_goal).await, 2);
}

#[sqlx::test]
async fn a_main_that_requires_no_check_asks_for_help_with_the_reason(pool: PgPool) {
    let mut work = Work::with_repo_checks(pool).await;
    let reason = "Main of `ada/poggle` requires no check, so nothing would prove the change.";
    for _ in 0..3_u8 {
        let run = work.until_launched(is_landing).await;
        let refused = Seen::Finished(Outcome::Broken(Cause::Refused));
        work.seen.insert(run, refused);
        work.summaries.insert(run, reason.to_owned());
        work.run_until(|step| matches!(step, Step::End(..))).await;
    }
    work.until_asked().await;
    assert_eq!(questions(&work).await.len(), 1);
    let landings = change(&work).await.runs;
    let landings = landings.iter().filter(|run| run.job == WireJob::Land);
    let said: Vec<_> = landings
        .map(|run| serde_json::to_value(&run.summary).unwrap()["text"].clone())
        .collect();
    assert_eq!(said, [reason, reason, reason]);
    assert_eq!(work.main.get(&repo()), Some(&commit(1)));
}

#[sqlx::test]
async fn an_open_issue_keeps_how_it_proves_its_change(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_running(is_build).await;
    assert_eq!(work.save_setup(&repo_checks_setup()).await, 2);

    let on_first = IssueSetup {
        version: 1,
        newer: None,
    };
    let details = change(&work).await;
    assert_eq!(details.setup, Some(on_first));
    assert_eq!(details.proof_kind, ProofKind::HiddenChecks);
    let path = format!("/api/issues/{}/setup", work.issue);
    let (status, error): (_, ErrorBody) = post_as(&pool, work.ada, &path, &Value::Null).await;
    assert_eq!(
        (status, error.code),
        (StatusCode::CONFLICT, ErrorCode::NotReady)
    );
    work.run_until(|step| *step == CLOSED).await;
    let checked = "select count(*) from run where job = 'check' and outcome = 'passed'";
    assert!(work.number(checked).await > 0);

    work.issue = work.another_issue().await;
    assert_eq!(change(&work).await.proof_kind, ProofKind::RepoChecks);
    work.seen.clear();
    work.run_until(|step| *step == CLOSED).await;
    let compared = "select count(*) from run where job = 'compare' and setup_version is null";
    assert!(work.number(compared).await > 0);

    // Also the other way round.
    work.issue = work.another_issue().await;
    work.until_running(is_plan).await;
    assert_eq!(work.save_setup(&setup()).await, 3);
    assert_eq!(change(&work).await.proof_kind, ProofKind::RepoChecks);
    let (_, issue): (_, Issue) = get(&pool, &format!("/api/issues/{}", work.issue)).await;
    assert_eq!(issue.number, work.issue.get());
}
