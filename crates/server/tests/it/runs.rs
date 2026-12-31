use api::{
    changes::Covered,
    commits::CommitHash,
    goals::GoalText,
    issues::Issue,
    maps::MapDifference,
    repos::RepoName,
    runs::{CheckKind, CheckResult, HandIn, RunResult, Verdict, WrittenCheck},
};
use kernel::{
    actors::Caller,
    authorization::Denied,
    ids::{AppId, RunId},
    issues::IssueState,
    runs::{Job, NotAccepted, Outcome},
    steps::Step,
};
use serde_json::json;
use server::{
    goals::{EditNumber, Goals, Words},
    issues::InvalidPlan,
    numbers::IssueNumber,
    runs::{HandInError, HandedIn, InvalidHandIn, InvalidResult, Runs, is_current},
};
use sqlx::{
    PgPool,
    types::{Json, Uuid},
};

use crate::{
    client::{enroll, get, key, post},
    history::{facts, newest},
    work::{REPO, Work, commit, covers, criterion, goal_text, handed_in, service},
};

#[sqlx::test]
async fn the_same_result_can_come_twice(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    for _ in 0..2_u8 {
        let planned = work.planned();
        work.hand_in(Caller::Run(run), run, planned).await.unwrap();
    }
    let ends = "select count(*) from event where type = 'run.ended'";
    assert_eq!(work.number(ends).await, 1);

    let other = HandIn {
        summary: "Something else".to_owned(),
        ..handed_in(work.planned())
    };
    let other = HandedIn::parse(other).unwrap();
    let runs: Runs = service(&pool, Caller::Run(run));
    let changed = runs.hand_in(&work.product, run, &other, work.now).await;
    assert!(matches!(
        changed,
        Err(HandInError::NotAccepted(NotAccepted::Ended))
    ));
}

#[sqlx::test]
async fn a_pod_cannot_hand_in_before_core_saw_its_image(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.run_until(|step| matches!(step, Step::Launch(_))).await;
    let run = *work.jobs.last_key_value().unwrap().0;
    let early = work.hand_in(Caller::Run(run), run, work.planned()).await;
    assert!(matches!(early, Err(HandInError::UnknownImage)));
    work.run_until(|step| matches!(step, Step::MarkStarted(_)))
        .await;
    work.hand_in(Caller::Run(run), run, work.planned())
        .await
        .unwrap();
}

#[test]
fn a_result_without_true_details_is_refused() {
    let whole = handed_in(RunResult::Passed);
    let silent = HandIn {
        summary: String::new(),
        ..whole.clone()
    };
    let nameless = HandIn {
        model_answered: Some(String::new()),
        ..whole.clone()
    };
    let paid = HandIn {
        cost_micro_usd: Some(-1),
        ..whole
    };
    for (details, error) in [
        (silent, InvalidHandIn::NoSummary),
        (nameless, InvalidHandIn::NoModel),
        (paid, InvalidHandIn::NegativeCost),
    ] {
        assert_eq!(HandedIn::parse(details), Err(error));
    }
}

#[sqlx::test]
async fn a_run_hands_in_only_its_own_result(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let by_geo = work.hand_in(Caller::Geo(work.ada), run, work.planned());
    assert!(matches!(
        by_geo.await,
        Err(HandInError::NotAccepted(NotAccepted::NotYours))
    ));
    let on_the_page = work.hand_in(Caller::Web(work.ada), run, work.planned());
    assert!(matches!(
        on_the_page.await,
        Err(HandInError::NotAllowed(Denied::Refused))
    ));
    let unknown = RunId::new(7);
    let by_nobody = work.hand_in(Caller::Run(unknown), run, work.planned());
    assert!(matches!(by_nobody.await, Err(HandInError::NotFound)));
    let result = work.hand_in(Caller::Run(unknown), unknown, work.planned());
    assert!(matches!(result.await, Err(HandInError::NotFound)));
}

#[sqlx::test]
async fn a_run_cannot_say_that_its_checks_are_good(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let tries = |job: &Job| matches!(job, Job::TryChecks { .. });
    let run = work.until_running(tries).await;
    let claimed = work.hand_in(Caller::Run(run), run, RunResult::Passed).await;
    assert!(matches!(
        claimed,
        Err(HandInError::NotAccepted(NotAccepted::WrongResult))
    ));
    let nothing = RunResult::Tried {
        checks: Vec::new(),
        mistakes: Vec::new(),
    };
    let untried = work.hand_in(Caller::Run(run), run, nothing).await;
    assert!(matches!(
        untried,
        Err(HandInError::InvalidResult(InvalidResult::OtherChecks))
    ));
}

#[sqlx::test]
async fn checks_of_an_older_meaning_do_not_come_back(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let tries = |job: &Job| matches!(job, Job::TryChecks { .. });
    work.until_running(tries).await;
    let old = commit(work.next_commit);
    let mut text = goal_text();
    text.criteria = vec![criterion(2, "It folds all")];
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let newer = Words::parse(text).unwrap();
    goals
        .edit(work.goal, EditNumber::new(1), newer)
        .await
        .unwrap();

    let writes = |job: &Job| matches!(job, Job::WriteChecks { .. });
    let run = work.until_running(writes).await;
    let again = RunResult::ChecksWritten {
        commit: CommitHash(old.as_str().to_owned()),
        checks: vec![WrittenCheck {
            name: "folds".to_owned(),
            proves: covers(),
            kind: CheckKind::New,
        }],
    };
    let result = work.hand_in(Caller::Run(run), run, again).await;
    assert!(
        matches!(
            result,
            Err(HandInError::InvalidResult(InvalidResult::SameChecks))
        ),
        "{result:?}"
    );
}

#[sqlx::test]
async fn a_failed_check_cannot_hide_behind_a_pass(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let checks = |job: &Job| matches!(job, Job::Check { .. });
    let run = work.until_running(checks).await;
    let result = |verdicts: &[Verdict]| RunResult::Checked {
        results: verdicts
            .iter()
            .map(|verdict| CheckResult {
                name: "folds".to_owned(),
                verdict: *verdict,
            })
            .collect(),
        map: Vec::new(),
    };
    let twice = result(&[Verdict::Failed, Verdict::Passed]);
    assert!(matches!(
        work.hand_in(Caller::Run(run), run, twice).await,
        Err(HandInError::InvalidResult(InvalidResult::Repeated(_)))
    ));
    work.hand_in(Caller::Run(run), run, result(&[Verdict::Failed]))
        .await
        .unwrap();
    assert!(matches!(work.step().await, Step::Remove(_)));
    let next = work.run_until(|step| matches!(step, Step::Start(_))).await;
    assert!(
        matches!(next, Step::Start(Job::Review { .. } | Job::Judge { .. })),
        "{next:?}"
    );
}

#[sqlx::test]
async fn a_plan_that_is_not_true_is_refused(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let waiting = work.another_issue().await;
    sqlx::query(
        "insert into issue_blocker (issue_id, blocker_id)
        select a.id, b.id from issue a, issue b where a.number = $1 and b.number = $2",
    )
    .bind(waiting.get())
    .bind(work.issue.get())
    .execute(&work.pool)
    .await
    .unwrap();

    let plan =
        |goal: i32, covers: Vec<Covered>, repo: &str, blocked_by: Vec<i32>| RunResult::Planned {
            goal: Some(goal),
            covers,
            repos: vec![RepoName(repo.to_owned())],
            map_change: Vec::new(),
            blocked_by,
        };
    let newer = vec![Covered::Criterion {
        id: "folds".to_owned(),
        revision: 2,
    }];
    let invented = vec![Covered::Promise {
        id: "invented".to_owned(),
        text: "Anything".to_owned(),
    }];
    let good = "ada/poggle";
    let goal = work.goal.get();
    let refused = [
        plan(99, covers(), good, vec![]),
        plan(goal, newer, good, vec![]),
        plan(goal, invented, good, vec![]),
        plan(goal, covers(), "ada/poggle-checks", vec![]),
        plan(goal, covers(), good, vec![99]),
        plan(goal, covers(), good, vec![work.issue.get()]),
        plan(goal, covers(), good, vec![waiting.get()]),
        RunResult::Planned {
            goal: Some(goal),
            covers: covers(),
            repos: vec![RepoName(good.to_owned())],
            map_change: vec![MapDifference::LinkAdded {
                from: String::new(),
                to: "stock".to_owned(),
            }],
            blocked_by: Vec::new(),
        },
    ];
    for untrue in refused {
        let result = work.hand_in(Caller::Run(run), run, untrue).await;
        assert!(
            matches!(&result, Err(HandInError::InvalidPlan(error))
                if !matches!(error, InvalidPlan::Database(_))),
            "{result:?}"
        );
    }
    let planned = "select count(*) from issue where goal_id is not null";
    assert_eq!(work.number(planned).await, 0);
    assert!(is_current(&work.pool, run, work.now).await.unwrap());
}

/// Each kind of difference that has a text, with a character that a person cannot see.
fn hidden_differences() -> [MapDifference; 4] {
    let part = || "stock".to_owned();
    let hidden = || format!("{}\u{200B}", Uuid::new_v4());
    [
        MapDifference::LibraryAdded {
            part: part(),
            library: hidden(),
        },
        MapDifference::LibraryRemoved {
            part: part(),
            library: hidden(),
        },
        MapDifference::PromiseChanged {
            promise: "stock/counts".to_owned(),
            text: Some(hidden()),
        },
        MapDifference::SafeguardChanged { file: hidden() },
    ]
}

#[sqlx::test]
async fn a_plan_with_hidden_text_is_refused(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    for difference in hidden_differences() {
        let mut planned = work.planned();
        if let RunResult::Planned { map_change, .. } = &mut planned {
            map_change.push(difference);
        }
        let result = work.hand_in(Caller::Run(run), run, planned).await;
        assert!(
            matches!(result, Err(HandInError::InvalidPlan(InvalidPlan::Map(_)))),
            "{result:?}"
        );
    }
    assert!(is_current(&work.pool, run, work.now).await.unwrap());
}

#[sqlx::test]
async fn a_checked_change_with_hidden_text_is_refused(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work
        .until_running(|job| matches!(job, Job::Check { .. }))
        .await;
    for difference in hidden_differences() {
        let checked = RunResult::Checked {
            results: Vec::new(),
            map: vec![difference],
        };
        let result = work.hand_in(Caller::Run(run), run, checked).await;
        assert!(
            matches!(
                result,
                Err(HandInError::InvalidResult(InvalidResult::Name(_)))
            ),
            "{result:?}"
        );
    }
    assert!(is_current(&work.pool, run, work.now).await.unwrap());
}

#[sqlx::test]
async fn a_plan_keeps_the_goal_that_a_person_chose(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    let words = Words::parse(goal_text()).unwrap();
    let other = goals.create(&work.product.name, &words).await.unwrap();
    let body = json!({"product": "poggle", "title": "Fold", "goal": work.goal.get()});
    let (_, issue): (_, Issue) = post(&pool, "/api/issues", &body).await;
    work.issue = IssueNumber::new(issue.number);

    let run = work.until_running(|job| *job == Job::Plan).await;
    let plan = |goal: Option<i32>, covers: Vec<Covered>| RunResult::Planned {
        goal,
        covers,
        repos: vec![RepoName(REPO.to_owned())],
        map_change: Vec::new(),
        blocked_by: Vec::new(),
    };
    for refused in [
        plan(Some(other.number.get()), covers()),
        plan(None, covers()),
    ] {
        let result = work.hand_in(Caller::Run(run), run, refused).await;
        assert!(
            matches!(
                result,
                Err(HandInError::InvalidPlan(InvalidPlan::OtherGoal))
            ),
            "{result:?}"
        );
    }
    let (_, unchanged): (_, Issue) = get(&pool, &format!("/api/issues/{}", issue.number)).await;
    assert_eq!(unchanged, issue);
    let planned = work.planned();
    work.hand_in(Caller::Run(run), run, planned).await.unwrap();
}

#[sqlx::test]
async fn two_plans_at_once_cannot_wait_for_each_other(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let first = (
        work.issue,
        work.until_running(|job| *job == Job::Plan).await,
    );
    work.issue = work.another_issue().await;
    let second = (
        work.issue,
        work.until_running(|job| *job == Job::Plan).await,
    );
    let plan = |blocker: IssueNumber| RunResult::Planned {
        goal: Some(work.goal.get()),
        covers: covers(),
        repos: vec![RepoName("ada/poggle".to_owned())],
        map_change: Vec::new(),
        blocked_by: vec![blocker.get()],
    };
    let (one, two) = tokio::join!(
        work.hand_in(Caller::Run(first.1), first.1, plan(second.0)),
        work.hand_in(Caller::Run(second.1), second.1, plan(first.0)),
    );
    let refused: Vec<_> = [one, two].into_iter().filter_map(Result::err).collect();
    assert!(
        matches!(
            refused.as_slice(),
            [HandInError::InvalidPlan(InvalidPlan::Circular)]
        ),
        "{refused:?}"
    );
}

#[sqlx::test]
async fn a_run_is_current_until_it_ends(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    assert!(is_current(&pool, run, work.now).await.unwrap());
    assert!(!is_current(&pool, RunId::new(7), work.now).await.unwrap());
    work.seen.remove(&run);
    assert!(matches!(
        work.step().await,
        Step::End(_, Outcome::Broken(_))
    ));
    assert!(!is_current(&pool, run, work.now).await.unwrap());
}

#[sqlx::test]
async fn a_run_in_a_pod_stays_with_the_first_owner_of_its_issue(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    work.give_to(enroll(&pool, "bob").await).await;
    let planned = work.planned();
    work.hand_in(Caller::Run(run), run, planned).await.unwrap();
    let worker = (
        Some(Uuid::from_u128(AppId::FACTORY.get())),
        Some(key(work.ada)),
        Some(Uuid::from_u128(run.get())),
    );
    assert_eq!(newest(&pool).await, worker);
}

#[sqlx::test]
async fn a_run_without_an_agent_is_the_work_of_core(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Closed))
        .await;
    let wrong = "select count(*) from run where (app_id = '00000000-0000-0000-0000-000000000001')
        <> (job in ('try_checks', 'check', 'combine', 'land', 'live_check'))";
    assert_eq!(work.number(wrong).await, 0);
}

#[sqlx::test]
async fn the_history_names_the_plan_before_and_after(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let first = work.until_running(|job| *job == Job::Plan).await;
    let planned = work.planned();
    work.hand_in(Caller::Run(first), first, planned.clone())
        .await
        .unwrap();
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;
    let new = Words::parse(GoalText {
        criteria: vec![criterion(2, "It folds all")],
        ..goal_text()
    });
    let goals: Goals = service(&pool, Caller::Web(work.ada));
    goals
        .edit(work.goal, EditNumber::FIRST, new.unwrap())
        .await
        .unwrap();
    let second = work.until_running(|job| *job == Job::Plan).await;
    let replanned = RunResult::Planned {
        goal: Some(work.goal.get()),
        covers: vec![Covered::Criterion {
            id: "folds".to_owned(),
            revision: 2,
        }],
        repos: vec![RepoName(REPO.to_owned())],
        map_change: Vec::new(),
        blocked_by: Vec::new(),
    };
    work.hand_in(Caller::Run(second), second, replanned.clone())
        .await
        .unwrap();

    let id = |run: RunId| Uuid::from_u128(run.get());
    let plans: Vec<_> = facts(&pool, &format!("issue/{}", work.issue))
        .await
        .into_iter()
        .filter(|(name, _)| name == "issue.planned")
        .map(|(_, data)| data)
        .collect();
    assert_eq!(
        plans,
        [
            json!({"plan": {"from": null, "to": id(first)}}),
            json!({"plan": {"from": id(first), "to": id(second)}}),
        ]
    );
    for (run, plan) in [(first, planned), (second, replanned)] {
        let kept: Json<RunResult> = sqlx::query_scalar("select report from run where id = $1")
            .bind(id(run))
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(kept.0, plan);
    }
}
