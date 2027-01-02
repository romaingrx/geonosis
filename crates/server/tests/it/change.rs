//! What the page of an issue shows about its change.

use api::{
    changes::ChangeDetails,
    commits::{CommitHash as WireCommit, PartDifference},
    decisions::{Asker, Decision, DecisionState, DecisionSubject},
    errors::{ErrorBody, ErrorCode},
    goals::GoalText,
    maps::MapDifference,
    repos::RepoName,
    runs::{Job as WireJob, RunResult, RunStatus, RunSummary},
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    issues::IssueState,
    runs::{Job, Outcome, Output},
    steps::Step,
};
use serde_json::{Value, json};
use server::{documents::VersionNumber, issues::Issues, runs::HandInError};
use sqlx::{
    PgPool,
    types::{Json, Uuid},
};

use crate::{
    client::{enroll, get, get_as, lose_access, member},
    work::{REPO, Work, commit, criterion, goal_text, part, planned, reason, repo, service},
};

fn path(work: &Work) -> String {
    format!("/api/issues/{}/change", work.issue)
}

async fn change(work: &Work) -> ChangeDetails {
    let (status, details) = get(&work.pool, &path(work)).await;
    assert_eq!(status, StatusCode::OK);
    details
}

async fn until(work: &mut Work, state: IssueState) {
    work.run_until(|step| *step == Step::Advance(state)).await;
}

/// The summary and the model of each run.
fn words(details: &ChangeDetails, job: WireJob) -> Vec<(RunSummary, Option<&str>)> {
    let runs = details.runs.iter().filter(|run| run.job == job);
    runs.map(|run| (run.summary.clone().unwrap(), run.model_answered.as_deref()))
        .collect()
}

fn done() -> RunSummary {
    RunSummary::Shown {
        text: "Done".to_owned(),
        can_be_quoted: true,
    }
}

#[sqlx::test]
async fn an_issue_without_a_plan_has_no_change(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let (_, details): (_, Value) = get(&pool, &path(&work)).await;
    assert_eq!(
        details,
        json!({
            "goal": {
                "number": 1,
                "product": "poggle",
                "owner": "ada",
                "edit": 1,
                "version": r#"["Constants are folded","poggle build",[["folds",1]]]"#,
                "document": Uuid::from_u128(work.document().await.get()),
                "approved": [],
                "text": goal_text(),
            },
            "covers": [],
            "description": {
                "document": Uuid::from_u128(work.description().await.get()),
                "number": 1,
                "text": "",
            },
            "planned_map": [],
            "proof": null,
            "proof_kind": "hidden_checks",
            "decisions": [],
            "runs": [],
            "comments": [],
            "setup": null,
        })
    );
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_change_has_these_names(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    let (_, details): (_, Value) = get(&pool, &path(&work)).await;
    assert_eq!(
        details["goal"],
        json!({
            "number": work.goal.get(),
            "product": "poggle",
            "owner": "ada",
            "edit": 1,
            "version": r#"["Constants are folded","poggle build",[["folds",1]]]"#,
            "document": Uuid::from_u128(work.document().await.get()),
            "approved": [{
                "edit": 1,
                "version": r#"["Constants are folded","poggle build",[["folds",1]]]"#,
            }],
            "text": {
                "outcome": "Constants are folded",
                "why": "Speed",
                "horizon": "now",
                "interface": "poggle build",
                "criteria": [{"id": "folds", "revision": 1, "text": "It folds", "check": "Run it"}],
            },
        })
    );
    assert_eq!(
        details["covers"],
        json!([{
            "covered": {"kind": "criterion", "id": "folds", "revision": 1},
            "text": "It folds",
            "check": "Run it",
            "is_proven": true,
        }])
    );
    let head: String = sqlx::query_scalar(
        "select input -> 'head' ->> $1 from run where job = 'check' order by id limit 1",
    )
    .bind(REPO)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(
        details["proof"],
        json!({"code": [{"repo": REPO, "commit": head}], "map": []})
    );

    assert_eq!(details["setup"], json!({"version": 1, "newer": null}));

    let run = &details["runs"][0];
    let id: Uuid = sqlx::query_scalar("select id from run where job = 'plan'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        *run,
        json!({
            "id": id,
            "product": "poggle",
            "issue": {"number": work.issue.get(), "attempt": 1},
            "job": "plan",
            "place": {"kind": "pod"},
            "status": "passed",
            "agent": {
                "role": "planner",
                "harness": "claude-code",
                "provider": "anthropic",
                "model": "claude-planner",
                "effort": null,
            },
            "setup": {"version": 1, "agent": "the-claude-planner"},
            "model_answered": "some-model",
            "cost_micro_usd": 12,
            "summary": {"kind": "shown", "text": "Done", "can_be_quoted": true},
            "conversation": {"state": "missing"},
            "description": 1,
            "created_at": run["created_at"],
        })
    );

    let decision = &details["decisions"][0];
    assert_eq!(
        *decision,
        json!({
            "id": decision["id"],
            "product": "poggle",
            "subject": {"kind": "goal", "goal": work.goal.get()},
            "version": decision["version"],
            "question": decision["question"],
            "input": {"kind": "pick", "options": ["yes", "no"]},
            "state": {
                "kind": "answered",
                "asked": "ada",
                "answer": {
                    "option": "yes",
                    "reason": {"kind": "shown", "text": "Good"},
                    "by": {"kind": "person", "login": "ada"},
                    "at": decision["state"]["answer"]["at"],
                },
            },
        })
    );
}

#[sqlx::test]
async fn a_new_meaning_is_not_proven(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    let edit = async |read, criteria| {
        let text = GoalText {
            criteria,
            ..goal_text()
        };
        work.edit_goal(read, text).await
    };

    assert!(change(&work).await.covers[0].is_proven);
    let edited = edit(VersionNumber::FIRST, vec![criterion(2, "It folds all")]).await;
    let details = change(&work).await;
    assert_eq!(details.covers[0].text, "It folds all");
    assert!(!details.covers[0].is_proven);

    let mut other = criterion(3, "It is fast");
    other.id = "fast".to_owned();
    edit(edited, vec![other]).await;
    assert_eq!(change(&work).await.covers, []);
}

#[sqlx::test]
async fn the_planned_and_the_found_map_are_there(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let link = |to: &str| {
        vec![MapDifference::LinkAdded {
            from: "web".to_owned(),
            to: to.to_owned(),
        }]
    };
    let check = work
        .until_running(|job| matches!(job, Job::Check { .. }))
        .await;
    sqlx::query("update issue set map_change = $1")
        .bind(Json(link("pay")))
        .execute(&pool)
        .await
        .unwrap();
    let before = change(&work).await;
    assert_eq!((before.planned_map, before.proof), (link("pay"), None));

    let mut found = serde_json::to_value(work.result(&work.jobs[&check].clone())).unwrap();
    found["map"] = serde_json::to_value(link("bank")).unwrap();
    let mut nameless = found.clone();
    nameless["map"][0]["from"] = json!("");
    let nameless = serde_json::from_value(nameless).unwrap();
    let refused = work.hand_in(Caller::Run(check), check, nameless).await;
    assert!(matches!(refused, Err(HandInError::InvalidResult(_))));
    let found = serde_json::from_value(found).unwrap();
    work.hand_in(Caller::Run(check), check, found)
        .await
        .unwrap();
    let after = change(&work).await;
    assert_eq!(after.planned_map, link("pay"));
    assert_eq!(after.proof.unwrap().map, link("bank"));
}

fn subjects(details: &ChangeDetails) -> Vec<Value> {
    let decisions = details.decisions.iter();
    decisions
        .map(|decision| {
            let subject = serde_json::to_value(&decision.subject).unwrap();
            subject.get("kind").unwrap().clone()
        })
        .collect()
}

/// A person approves the interface with the goal.
#[sqlx::test]
async fn a_change_without_a_change_of_the_map_asks_only_about_its_goal(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_running(|job| matches!(job, Job::Review { .. }))
        .await;
    assert_eq!(subjects(&change(&work).await), ["goal"]);
}

/// A plan could name this difference before migration 6.
#[sqlx::test]
async fn an_issue_that_planned_a_change_of_an_interface_goes_on(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let planner = work.until_running(|job| *job == Job::Plan).await;
    let added = MapDifference::PartAdded {
        part: "folder".to_owned(),
    };
    let mut plan = planned();
    if let RunResult::Planned { map_change, .. } = &mut plan {
        map_change.push(added);
    }
    work.hand_in(Caller::Run(planner), planner, plan)
        .await
        .unwrap();
    work.until_running(|job| matches!(job, Job::Build { .. }))
        .await;
    sqlx::raw_sql(
        r#"alter table run disable trigger a_result_is_final;
        update run set report = replace(report::text, 'part_added', 'interface_changed')::jsonb;
        alter table run enable trigger a_result_is_final;
        update issue set map_change = '[{"kind": "interface_changed", "part": "folder"}]'"#,
    )
    .execute(&pool)
    .await
    .unwrap();

    sqlx::raw_sql(include_str!(
        "../../migrations/0006_drop_interface_changes.sql"
    ))
    .execute(&pool)
    .await
    .unwrap();

    let before = change(&work).await;
    assert_eq!(before.planned_map, []);
    assert_eq!(subjects(&before), ["goal", "map_change"]);
    work.until_running(|job| matches!(job, Job::Review { .. }))
        .await;
    let builds = work.jobs.values();
    let builds = builds.filter(|job| matches!(job, Job::Build { .. }));
    assert_eq!(builds.count(), 1);
    assert_eq!(change(&work).await.decisions, before.decisions);
    let (status, _) = get::<Value>(&pool, &format!("/api/issues/{}/history", work.issue)).await;
    assert_eq!(status, StatusCode::OK);
}

/// The words of these runs can tell a builder about the hidden checks.
#[sqlx::test]
async fn a_secret_summary_waits_until_the_issue_is_closed(pool: PgPool) {
    let model = Some("some-model");
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    let details = change(&work).await;
    assert_eq!(words(&details, WireJob::Build), [(done(), model)]);
    for secret in [WireJob::WriteChecks, WireJob::TryChecks, WireJob::Check] {
        assert_eq!(words(&details, secret), [(RunSummary::Hidden, None)]);
    }

    until(&mut work, IssueState::Closed).await;
    let closed = change(&work).await;
    let shown = RunSummary::Shown {
        text: "Done".to_owned(),
        can_be_quoted: false,
    };
    assert_eq!(words(&closed, WireJob::WriteChecks), [(shown, model)]);
}

#[sqlx::test]
async fn an_open_question_names_who_has_to_answer(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_help_is_asked().await;
    let details = change(&work).await;
    let runs: Vec<_> = details.runs.iter().map(|run| run.status).collect();
    assert_eq!(runs, [RunStatus::Broken; 3]);
    let last = serde_json::to_value(details.decisions.last().unwrap()).unwrap();
    assert_eq!(last["state"], json!({"kind": "open", "asked": "ada"}));
    assert_eq!(
        last["subject"],
        json!({
            "kind": "question",
            "issue": work.issue.get(),
            "asker": { "kind": "core", "run": details.runs.last().unwrap().id },
        })
    );
}

#[sqlx::test]
async fn a_question_about_a_run_that_broke_off_comes_with_its_reason(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_broken_off(|job| *job == Job::Plan).await;
    let plan = change(&work).await;
    assert_eq!(
        words(&plan, WireJob::Plan),
        vec![(done(), Some("some-model")); 3]
    );
    let DecisionSubject::Question {
        asker: Asker::Core { run },
        ..
    } = plan.decisions.last().unwrap().subject
    else {
        panic!("{:?}", plan.decisions);
    };
    assert_eq!(run, plan.runs.last().map(|last| last.id));

    work.say_yes().await;
    work.until_broken_off(|job| matches!(job, Job::WriteChecks { .. }))
        .await;
    let checks = change(&work).await;
    let hidden = vec![(RunSummary::Hidden, None); 3];
    assert_eq!(words(&checks, WireJob::WriteChecks), hidden);
    assert_eq!(open_questions(&checks), 1);
}

fn open_questions(details: &ChangeDetails) -> usize {
    let is_open = |one: &&Decision| matches!(one.state, DecisionState::Open { .. });
    details.decisions.iter().filter(is_open).count()
}

/// The code of each question about a merge, from old to new.
fn merges(details: &ChangeDetails) -> Vec<&[PartDifference]> {
    let merges = details.decisions.iter().filter_map(|one| {
        if let DecisionSubject::Merge { code, .. } = &one.subject {
            Some(code.as_slice())
        } else {
            None
        }
    });
    merges.collect()
}

fn difference(base: u8, head: u8, title: Option<&str>) -> PartDifference {
    PartDifference {
        repo: RepoName(REPO.to_owned()),
        base: WireCommit(commit(base).as_str().to_owned()),
        head: WireCommit(commit(head).as_str().to_owned()),
        title: title.map(ToOwned::to_owned),
    }
}

/// Stands in for another build, with two parts.
async fn build_again(pool: &PgPool) {
    let parts = [98, 99].map(|number| json!({"repo": REPO, "commit": commit(number).as_str()}));
    let code = [
        part(&repo(), &commit(98), None),
        part(&repo(), &commit(99), Some("Page")),
    ];
    sqlx::raw_sql("alter table run disable trigger user")
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("update run set input = $1, output = $2, report = $3 where job = 'build'")
        .bind(json!({"base": {REPO: commit(1).as_str()}}))
        .bind(json!({"parts": parts}))
        .bind(json!({"kind": "built", "code": code}))
        .execute(pool)
        .await
        .unwrap();
}

#[sqlx::test]
async fn a_merge_names_the_code_that_its_answer_covers(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    work.until_asked().await;
    let asked = change(&work).await;
    assert_eq!(merges(&asked).len(), 1);
    let [PartDifference { repo, base, .. }] = merges(&asked)[0] else {
        panic!("{:?}", asked.decisions);
    };
    let first = difference(1, 1, None);
    assert_eq!((repo, base), (&first.repo, &first.base));

    build_again(&pool).await;
    work.until_asked().await;
    let parts = [difference(1, 98, None), difference(98, 99, Some("Page"))];
    assert_eq!(merges(&change(&work).await), [parts]);
}

#[sqlx::test]
async fn an_approved_merge_keeps_its_code_when_the_issue_is_closed(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    work.until_asked().await;
    let asked = change(&work).await;
    work.say_yes().await;
    until(&mut work, IssueState::Closed).await;
    let closed = change(&work).await;
    assert_eq!(merges(&closed), merges(&asked));
    assert_eq!(merges(&closed)[0].len(), 1);
}

async fn edit_goal(work: &Work) {
    let text = GoalText {
        outcome: "Constants are folded twice".to_owned(),
        ..goal_text()
    };
    work.edit_goal(VersionNumber::FIRST, text).await;
}

/// Nobody takes a question back, so the old one stays open in the database.
#[sqlx::test]
async fn a_question_about_an_older_goal_waits_for_nobody(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    assert_eq!(open_questions(&change(&work).await), 1);
    edit_goal(&work).await;
    assert_eq!(open_questions(&change(&work).await), 0);

    work.until_asked().await;
    assert_eq!(work.open_decisions().await.len(), 2);
    assert_eq!(open_questions(&change(&work).await), 1);
}

#[sqlx::test]
async fn a_merge_waits_only_for_the_newest_build(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Ship).await;
    work.until_asked().await;
    assert_eq!(open_questions(&change(&work).await), 1);

    sqlx::query("update decision set version = 'older' where answer is null")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(open_questions(&change(&work).await), 0);
}

/// The rows are as the version before the parts wrote them.
#[sqlx::test]
async fn a_build_that_was_saved_before_there_were_parts_still_lands(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_running(|job| matches!(job, Job::Check { .. }))
        .await;
    let head: String =
        sqlx::query_scalar("select output -> 'head' ->> $1 from run where job = 'build'")
            .bind(REPO)
            .fetch_one(&pool)
            .await
            .unwrap();
    sqlx::raw_sql("alter table run disable trigger user")
        .execute(&pool)
        .await
        .unwrap();
    let code = json!([{"repo": REPO, "commit": head}]);
    let old = [
        ("build", "output", json!({"head": {REPO: head}})),
        ("build", "report", json!({"kind": "built", "code": code})),
    ];
    for (job, column, value) in old {
        let sql = format!("update run set {column} = $1 where job = '{job}'");
        sqlx::query(sqlx::AssertSqlSafe(sql))
            .bind(value)
            .execute(&pool)
            .await
            .unwrap();
    }
    let input = "update run set input = jsonb_build_object(
            'base', input -> 'base', 'head', $1::jsonb, 'checks', input -> 'checks')
        where job = 'check'";
    sqlx::query(input)
        .bind(json!({REPO: head}))
        .execute(&pool)
        .await
        .unwrap();

    until(&mut work, IssueState::Closed).await;
    let merge = merges(&change(&work).await)[0][0].clone();
    assert_eq!((merge.head.0, merge.title), (head, None));
}

/// Main moved, so the approved build is combined and checked again.
#[sqlx::test]
async fn the_next_owner_still_has_to_approve_a_merge_under_way(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    work.give_to(bob).await;
    until(&mut work, IssueState::Ship).await;
    work.main.insert(repo(), commit(99));
    work.run_until(|step| matches!(step, Step::Start(Job::Combine { .. })))
        .await;
    lose_access(&pool, bob).await;
    work.until_asked().await;

    let details = change(&work).await;
    assert_eq!(details.proof, None);
    assert_eq!(open_questions(&details), 1);
}

/// The change is on main, so a no to its goal cannot stop it any more.
#[sqlx::test]
async fn nobody_has_to_approve_a_change_that_landed(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_running(|job| matches!(job, Job::Land(_))).await;
    edit_goal(&work).await;
    work.until_asked().await;
    assert_eq!(open_questions(&change(&work).await), 1);

    work.run_until(|step| matches!(step, Step::End(_, Outcome::Passed(Output::Landed(_)))))
        .await;
    let details = change(&work).await;
    assert_eq!(open_questions(&details), 0);
    let first = &details.decisions[0];
    assert!(matches!(first.subject, DecisionSubject::Goal { .. }));
    assert_ne!(first.version, details.goal.unwrap().version);
}

#[sqlx::test]
async fn a_dropped_issue_waits_for_nobody(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_asked().await;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Nobody wants it"))
        .await
        .unwrap();
    assert_eq!(open_questions(&change(&work).await), 0);
}

#[sqlx::test]
async fn a_dropped_issue_keeps_what_was_done(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    until(&mut work, IssueState::Build).await;
    let issues: Issues = service(&pool, Caller::Web(work.ada));
    issues
        .drop(&work.product, work.issue, &reason("Nobody wants it"))
        .await
        .unwrap();
    let details = change(&work).await;
    assert_eq!(details.covers.len(), 1);
    assert_eq!(details.proof, None);
    assert_eq!(details.runs[0].job, WireJob::Plan);
}

#[sqlx::test]
async fn only_people_of_the_product_see_the_change(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let (status, _): (_, ChangeDetails) = get_as(&pool, bob, &path(&work)).await;
    assert_eq!(status, StatusCode::OK);

    let eve = enroll(&pool, "eve").await;
    for path in [path(&work), "/api/issues/99/change".to_owned()] {
        let (refused, error): (_, ErrorBody) = get_as(&pool, eve, &path).await;
        assert_eq!(refused, StatusCode::NOT_FOUND);
        assert_eq!(error.code, ErrorCode::IssueNotFound);
    }
}
