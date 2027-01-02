//! What a person reads of the code of an issue, from the page to a stand-in for GitHub.

use std::time::Duration;

use api::{
    changes::ChangeDetails,
    code::{ChangedCode, FileChange, PartCode},
    decisions::{Decision, DecisionSubject},
    errors::{ErrorBody, ErrorCode},
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::{commits::CommitHash, ids::PersonId, issues::IssueState, repos::Commits, steps::Step};
use serde::de::DeserializeOwned;
use server::{authentication::SignIn, github::GitHub, signals::Signals};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{enroll, get, send},
    conversations::conversations,
    git_host::{GitHost, Trouble},
    github::{Files, KEY, connect},
    work::{Real, Work, checks_repo, commit, repo},
};

/// An issue that asks whether its code can go to main, with the code on GitHub.
pub(crate) struct Reading {
    pub(crate) host: GitHost,
    pub(crate) github: GitHub,
    pub(crate) work: Work,
    pub(crate) merge: Uuid,
}

impl Reading {
    pub(crate) async fn new(pool: PgPool, before: Files<'_>, after: Files<'_>) -> Self {
        let host = GitHost::new(&[&repo(), &checks_repo()], &KEY).await;
        let main = host.commit(&repo(), &[], "Main", before);
        host.set_main(&repo(), &main);
        let github = connect(&host, [repo(), checks_repo()].into())
            .await
            .unwrap();
        let mut work = Work::new(pool).await;
        work.main = Commits::from([(repo(), main), (checks_repo(), commit(1))]);
        let merge = Uuid::nil();
        let mut reading = Self {
            host,
            github,
            work,
            merge,
        };
        reading.build(&[after]).await;
        reading
    }

    /// The agent commits these files, one commit for each part, and core asks for the merge.
    pub(crate) async fn build(&mut self, parts: &[Files<'_>]) {
        let mut commits = vec![self.work.main.get(&repo()).cloned().unwrap()];
        for files in parts {
            let parent = commits.last().unwrap();
            commits.push(self.host.commit(&repo(), &[parent], "Change", files));
        }
        let head = commits.pop().unwrap();
        self.work.real = Some(Real {
            earlier: commits.split_off(1),
            head,
            checks: commit(2),
        });
        self.work
            .run_until(|step| *step == Step::Advance(IssueState::Ship))
            .await;
        self.work.until_asked().await;
        self.merge = merge(&self.work).await;
    }

    fn path(&self) -> String {
        path(&self.work.issue.to_string(), self.merge)
    }

    pub(crate) async fn ask<T: DeserializeOwned>(
        &self,
        person: PersonId,
        path: &str,
    ) -> (StatusCode, T) {
        let app = server::people_app(
            self.work.pool.clone(),
            SignIn::Off(person),
            self.github.clone(),
            conversations(),
            Signals::default(),
        );
        send(app, Request::get(path).body(Body::empty()).unwrap()).await
    }

    async fn part(&self) -> PartCode {
        let (status, code): (_, ChangedCode) = self.ask(self.work.ada, &self.path()).await;
        assert_eq!((status, code.parts.len()), (StatusCode::OK, 1));
        assert_eq!(code.build.number, 1);
        code.parts.into_iter().next().unwrap()
    }

    pub(crate) async fn fails(&self, person: PersonId, path: &str) -> (StatusCode, ErrorCode) {
        let (status, error): (_, ErrorBody) = self.ask(person, path).await;
        (status, error.code)
    }

    pub(crate) async fn close(&mut self) {
        self.work.say_yes().await;
        self.work
            .run_until(|step| *step == Step::Advance(IssueState::Closed))
            .await;
    }
}

fn path(issue: &str, decision: Uuid) -> String {
    format!("/api/issues/{issue}/code?decision={decision}")
}

async fn decisions(work: &Work) -> Vec<Decision> {
    let path = format!("/api/issues/{}/change", work.issue);
    let (_, details): (_, ChangeDetails) = get(&work.pool, &path).await;
    details.decisions
}

async fn merge(work: &Work) -> Uuid {
    let all = decisions(work).await;
    let is_merge = |one: &&Decision| matches!(one.subject, DecisionSubject::Merge { .. });
    all.iter().rfind(is_merge).unwrap().id
}

const ONE: Files<'_> = &[("a", b"one\n")];
const TWO: Files<'_> = &[("a", b"two\n")];

#[sqlx::test]
async fn a_person_reads_each_changed_file(pool: PgPool) {
    let moved: &[u8] = b"1\n2\n3\n4\n5\n";
    let before: Files<'_> = &[
        ("a", b"one\n"),
        ("gone", b"x\n"),
        ("old", moved),
        ("same", b"s\n"),
    ];
    let after: Files<'_> = &[
        ("a", b"two\nthree\n"),
        ("name", moved),
        ("new", b"n\n"),
        ("same", b"s\n"),
    ];
    let part = Reading::new(pool, before, after).await.part().await;

    assert!(part.is_whole);
    let files: Vec<_> = part
        .files
        .iter()
        .map(|file| (file.path.as_str(), &file.change, file.added, file.removed))
        .collect();
    let renamed = FileChange::Renamed {
        from: "old".to_owned(),
    };
    let expected = [
        ("a", &FileChange::Modified, 2, 1),
        ("gone", &FileChange::Removed, 0, 1),
        ("name", &renamed, 0, 0),
        ("new", &FileChange::Added, 1, 0),
    ];
    assert_eq!(files, expected);
    let patch = part.files[0].patch.as_deref();
    assert_eq!(patch, Some("@@ -1 +1,2 @@\n-one\n+two\n+three"));
    assert_eq!(part.files[2].patch, None, "only its name changed");
}

#[sqlx::test]
async fn a_file_without_all_of_its_lines_shows_none(pool: PgPool) {
    let cut = "x\n".repeat(1500);
    let left_out = "x\n".repeat(2500);
    let end = "c\n".repeat(4);
    let cut_at_its_end = ["x\n".repeat(998), end.clone()].concat();
    let before: Files<'_> = &[("cut at its end", end.as_bytes())];
    let after: Files<'_> = &[
        ("binary", b"\0\x01"),
        ("cut", cut.as_bytes()),
        ("cut at its end", cut_at_its_end.as_bytes()),
        ("left out", left_out.as_bytes()),
        ("whole", b"x\n"),
    ];
    let part = Reading::new(pool, before, after).await.part().await;
    let shown: Vec<_> = part
        .files
        .iter()
        .map(|file| (file.path.as_str(), file.added, file.patch.is_some()))
        .collect();
    let expected = [
        ("binary", 0, false),
        ("cut", 1500, false),
        ("cut at its end", 998, false),
        ("left out", 2500, false),
        ("whole", 1, true),
    ];
    assert_eq!(shown, expected);
}

#[sqlx::test]
async fn a_part_with_more_files_than_github_gives_is_not_whole(pool: PgPool) {
    let names: Vec<_> = (0..301).map(|number| format!("{number:03}")).collect();
    let after: Vec<_> = names.iter().map(|name| (name.as_str(), &b""[..])).collect();
    let part = Reading::new(pool, &[], &after).await.part().await;
    assert_eq!((part.files.len(), part.is_whole), (300, false));
}

#[sqlx::test]
async fn the_code_stays_after_the_merge(pool: PgPool) {
    let mut reading = Reading::new(pool, ONE, TWO).await;
    let asked = reading.part().await;
    reading.close().await;
    assert_eq!(reading.part().await, asked);
}

/// Main moved after the yes, so the part was made again on top of it.
#[sqlx::test]
async fn a_part_that_landed_on_a_newer_main_shows_as_it_landed(pool: PgPool) {
    let mut reading = Reading::new(pool, ONE, TWO).await;
    let asked = reading.part().await;
    let host = &reading.host;
    let moved: Files<'_> = &[("a", b"one\n"), ("b", b"other\n")];
    let moved = host.commit(&repo(), &[&host.main(&repo())], "Other", moved);
    let landed: Files<'_> = &[("a", b"two\n"), ("b", b"other\n")];
    let landed = host.commit(&repo(), &[&moved], "Change", landed);
    reading.work.main.insert(repo(), moved.clone());
    reading.work.real = Some(Real {
        earlier: Vec::new(),
        head: landed.clone(),
        checks: commit(2),
    });
    reading.close().await;

    let part = reading.part().await;
    let commits = [&part.difference.base.0, &part.difference.head.0];
    assert_eq!(commits, [&moved, &landed].map(CommitHash::as_str));
    assert_eq!(part.files, asked.files);
}

#[sqlx::test]
async fn only_the_question_about_this_merge_opens_the_code(pool: PgPool) {
    let reading = Reading::new(pool, ONE, TWO).await;
    let (work, ada) = (&reading.work, reading.work.ada);
    let issue = work.issue.to_string();
    let other = work.another_issue().await.to_string();
    let goal = decisions(work).await;
    let goal = goal
        .iter()
        .find(|one| matches!(one.subject, DecisionSubject::Goal { .. }))
        .unwrap();
    let no_issue = (StatusCode::NOT_FOUND, ErrorCode::IssueNotFound);
    let no_merge = (StatusCode::NOT_FOUND, ErrorCode::DecisionNotFound);
    let invalid = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
    let mallory = enroll(&work.pool, "mallory").await;

    reading.host.set(Trouble::None);
    for (person, path, expected) in [
        (ada, path("99", reading.merge), no_issue),
        (mallory, reading.path(), no_issue),
        (ada, path(&other, reading.merge), no_merge),
        (ada, path(&issue, goal.id), no_merge),
        (ada, path(&issue, Uuid::nil()), no_merge),
        (ada, format!("/api/issues/{issue}/code"), invalid),
        (
            ada,
            format!("{}&repo=ada/poggle-checks", reading.path()),
            invalid,
        ),
    ] {
        assert_eq!(reading.fails(person, &path).await, expected, "{path}");
    }
    assert_eq!(reading.host.calls(), 0, "core asked GitHub for nothing");
}

#[sqlx::test]
async fn a_code_host_that_fails_is_not_a_failure_of_the_server(pool: PgPool) {
    let mut reading = Reading::new(pool, ONE, TWO).await;
    let ada = reading.work.ada;
    let path = reading.path();
    let failed = (StatusCode::BAD_GATEWAY, ErrorCode::CodeHostFailed);
    let missing = (StatusCode::NOT_FOUND, ErrorCode::CodeNotFound);
    for (trouble, expected) in [
        (Trouble::Slow(Duration::from_secs(9)), failed),
        (Trouble::RateLimit, failed),
        (Trouble::Hidden, missing),
    ] {
        reading.host.set(trouble);
        assert_eq!(reading.fails(ada, &path).await, expected);
        assert!(
            !decisions(&reading.work).await.is_empty(),
            "the issue still works"
        );
    }
    reading.github = GitHub::default();
    assert_eq!(reading.fails(ada, &path).await, missing);
}
