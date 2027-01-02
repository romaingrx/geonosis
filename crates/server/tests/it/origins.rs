//! From a line of code to the issue, the run and the people behind it.

use std::time::Duration;

use api::{
    code::LastBuild,
    errors::ErrorCode,
    issues::Issue,
    origins::{LineOrigins, Origin, OriginCommit, OriginIssue, OriginRange},
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    commits::CommitHash,
    ids::PersonId,
    products::ProductName,
    runs::{Job, Outcome},
    steps::{Seen, Step},
};
use serde_json::json;
use server::{
    goals::{Goals, Words},
    numbers::IssueNumber,
};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{member, post},
    code::Reading,
    git_host::Trouble,
    github::Files,
    work::{Real, commit, goal_text, repo, service, setup},
};

impl Reading {
    fn origins(&self, part: &str, file: &str) -> String {
        let (issue, merge) = (self.work.issue, self.merge);
        format!("/api/issues/{issue}/code/origins?decision={merge}&part={part}&path={file}")
    }

    async fn read(&self, person: PersonId, part: &str, file: &str) -> LineOrigins {
        let (status, origins) = self.ask(person, &self.origins(part, file)).await;
        assert_eq!(status, StatusCode::OK);
        origins
    }

    /// The change lands, and another issue of this product builds on it.
    async fn next(&mut self, parts: &[Files<'_>]) {
        self.close().await;
        self.work.issue = self.work.another_issue().await;
        self.build(parts).await;
    }

    async fn build_of(&self, issue: IssueNumber) -> Uuid {
        sqlx::query_scalar(
            "select run.id from run join issue on issue.id = issue_id
            where number = $1 and job = 'build' order by run.id desc limit 1",
        )
        .bind(issue.get())
        .fetch_one(&self.work.pool)
        .await
        .unwrap()
    }
}

fn of_line(origins: &LineOrigins, line: u32) -> &OriginCommit {
    let holds = |range: &&OriginRange| (range.first..=range.last).contains(&line);
    let range = origins.ranges.iter().find(holds).unwrap();
    let is_it = |one: &&OriginCommit| one.commit == range.commit;
    origins.commits.iter().find(is_it).unwrap()
}

fn issue(number: IssueNumber, goal: i32) -> OriginIssue {
    OriginIssue {
        number: number.get(),
        title: "Fold constants".to_owned(),
        goal: Some(goal),
    }
}

const MAIN: Files<'_> = &[("a", b"one\ntwo\nthree\n")];
const FIRST: Files<'_> = &[("a", b"one\nTWO\nthree\n")];
const SECOND: Files<'_> = &[("a", b"one\nTWO\nTHREE\n")];
const THIRD: Files<'_> = &[("a", b"new\none\nTWO\nTHREE\n"), ("b", b"b\n")];

#[sqlx::test]
async fn neighbouring_lines_lead_to_the_issues_that_wrote_them(pool: PgPool) {
    let mut reading = Reading::new(pool, MAIN, FIRST).await;
    let first = reading.work.issue;
    reading.next(&[SECOND]).await;
    let second = reading.work.issue;
    reading.next(&[THIRD]).await;
    let ada = reading.work.ada;
    // An admin can also answer for somebody else who was asked.
    sqlx::query(
        "insert into decision select (jsonb_populate_record(yes, jsonb_build_object('id', uuidv7()))).*
            from decision yes where subject = 'merge' and answer = 'yes'",
    )
    .execute(&reading.work.pool)
    .await
    .unwrap();
    let origins = reading.read(ada, "1", "a").await;

    let base = reading.work.main.get(&repo()).map(CommitHash::as_str);
    assert_eq!(
        Some(origins.base.0.as_str()),
        base,
        "the numbers of the lines before"
    );
    let goal = reading.work.goal.get();
    for (line, number) in [(2, first), (3, second)] {
        let found = of_line(&origins, line).origin.clone();
        let approved = match &found {
            Origin::Landed { approvals, .. } => approvals.clone(),
            Origin::ThisChange | Origin::Reverted { .. } | Origin::Commit => Vec::new(),
        };
        let people: Vec<_> = approved.iter().map(|yes| yes.person.as_str()).collect();
        assert_eq!(people, ["ada"]);
        let expected = Origin::Landed {
            issue: issue(number, goal),
            build: LastBuild {
                run: reading.build_of(number).await,
                number: 1,
            },
            approvals: approved,
        };
        assert_eq!(found, expected, "line {line}");
    }

    let old = of_line(&origins, 1);
    assert_eq!(
        (old.subject.as_deref(), &old.origin),
        (Some("Main"), &Origin::Commit)
    );
    assert_eq!(old.author.as_deref(), Some("Ada"));
    assert!(old.at.is_some());

    let empty = reading.read(ada, "1", "b").await;
    assert_eq!((empty.ranges, empty.commits), (Vec::new(), Vec::new()));
}

#[sqlx::test]
async fn a_renamed_file_keeps_the_origins_of_its_old_name(pool: PgPool) {
    let after: Files<'_> = &[("name", b"one\ntwo\nthree\n")];
    let reading = Reading::new(pool, MAIN, after).await;
    let origins = reading.read(reading.work.ada, "1", "name").await;
    assert_eq!(of_line(&origins, 3).subject.as_deref(), Some("Main"));
}

#[sqlx::test]
async fn a_person_sees_only_the_commit_of_an_issue_that_they_may_not_see(pool: PgPool) {
    let mut reading = Reading::new(pool.clone(), MAIN, FIRST).await;
    let bob = member(&pool, "bob").await;
    let (goal, product) = (reading.work.goal, reading.work.product.name.clone());
    reading.close().await;

    let shop = ProductName::parse("shop").unwrap();
    let goals: Goals = service(&pool, Caller::Web(reading.work.ada));
    let words = Words::parse(goal_text()).unwrap();
    reading.work.goal = goals.create(&shop, &words).await.unwrap().number;
    let body = json!({
        "product": "shop", "title": "Secret", "goal": reading.work.goal.get(),
    });
    let (_, secret): (_, Issue) = post(&pool, "/api/issues", &body).await;
    reading.work.issue = IssueNumber::new(secret.number);
    reading.work.product.name = shop;
    reading.work.save_setup(&setup()).await;
    reading.build(&[SECOND]).await;
    reading.close().await;

    reading.work.product.name = product;
    reading.work.goal = goal;
    reading.work.issue = reading.work.another_issue().await;
    reading.build(&[THIRD]).await;

    let (ada, all) = (reading.work.ada, [2, 3]);
    let origins = [
        reading.read(ada, "1", "a").await,
        reading.read(bob, "1", "a").await,
    ];
    let has_issue = origins
        .each_ref()
        .map(|origins| all.map(|line| of_line(origins, line).origin != Origin::Commit));
    assert_eq!(has_issue, [[true, true], [true, false]]);
}

#[sqlx::test]
async fn a_line_of_an_earlier_part_belongs_to_the_same_change(pool: PgPool) {
    let mut reading = Reading::new(pool, MAIN, MAIN_AND_MORE).await;
    reading.next(&[FIRST, SECOND]).await;
    let ada = reading.work.ada;
    let asked = reading.read(ada, "2", "a").await;
    assert_eq!(of_line(&asked, 2).origin, Origin::ThisChange);
    assert_eq!(of_line(&asked, 3).origin, Origin::Commit);
    reading.close().await;
    assert_eq!(reading.read(ada, "2", "a").await, asked);
}

const MAIN_AND_MORE: Files<'_> = &[("a", b"one\ntwo\nthree\n"), ("more", b"m\n")];

#[sqlx::test]
async fn a_line_that_came_back_says_which_change_was_taken_out(pool: PgPool) {
    let mut reading = Reading::new(pool, MAIN, FIRST).await;
    let (host, work) = (&reading.host, &mut reading.work);
    work.say_yes().await;
    let run = work.until_running(|job| *job == Job::LiveCheck).await;
    let landed = work.main.get(&repo()).cloned().unwrap();
    let back = host.commit(&repo(), &[&landed], "Revert", MAIN);
    work.real = Some(Real {
        earlier: Vec::new(),
        head: back.clone(),
        checks: commit(2),
    });
    work.seen.insert(run, Seen::Finished(Outcome::Failed));
    work.run_until(|step| matches!(step, Step::Back { .. }))
        .await;
    assert_eq!(work.main.get(&repo()), Some(&back));
    reading.build(&[SECOND]).await;

    let origins = reading.read(reading.work.ada, "1", "a").await;
    let (number, goal) = (reading.work.issue, reading.work.goal.get());
    let expected = Origin::Reverted {
        issue: issue(number, goal),
    };
    assert_eq!(of_line(&origins, 2).origin, expected);
}

#[sqlx::test]
async fn only_a_file_of_this_change_has_origins(pool: PgPool) {
    let before: Files<'_> = &[("a", b"one\n"), ("same", b"s\n")];
    let after: Files<'_> = &[("a", b"two\n"), ("same", b"s\n")];
    let mut reading = Reading::new(pool, before, after).await;
    let ada = reading.work.ada;
    let no_file = (StatusCode::NOT_FOUND, ErrorCode::CodeNotFound);
    let no_merge = (StatusCode::NOT_FOUND, ErrorCode::DecisionNotFound);
    let invalid = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
    let bare = reading.origins("1", "a");

    for (path, calls, expected) in [
        (reading.origins("1", "same"), 1, no_file),
        (reading.origins("1", "missing"), 1, no_file),
        (reading.origins("0", "a"), 0, no_file),
        (reading.origins("2", "a"), 0, no_file),
        (reading.origins("-1", "a"), 0, invalid),
        (format!("{bare}&repo=ada/poggle-checks"), 0, invalid),
        (format!("{bare}&commit={}", "a".repeat(40)), 0, invalid),
    ] {
        reading.host.set(Trouble::None);
        assert_eq!(reading.fails(ada, &path).await, expected, "{path}");
        assert_eq!(reading.host.calls(), calls, "{path}");
    }

    reading.host.set(Trouble::None);
    reading.merge = Uuid::nil();
    let other = reading.origins("1", "a");
    assert_eq!(reading.fails(ada, &other).await, no_merge);
    assert_eq!(reading.host.calls(), 0);
}

#[sqlx::test]
async fn origins_that_github_does_not_give_are_not_a_failure_of_the_server(pool: PgPool) {
    let reading = Reading::new(pool, MAIN, FIRST).await;
    let failed = (StatusCode::BAD_GATEWAY, ErrorCode::CodeHostFailed);
    let path = reading.origins("1", "a");
    for trouble in [
        Trouble::Slow(Duration::from_secs(5)),
        Trouble::RateLimit,
        Trouble::Before(2),
    ] {
        reading.host.set(trouble);
        assert_eq!(reading.fails(reading.work.ada, &path).await, failed);
    }
}
