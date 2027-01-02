//! The code of a build, from its pod to a person.

use std::{
    fs::File,
    time::{Duration, SystemTime},
};

use api::{
    code::{ChangedFile, CodePart, CodePiece, FileChange, LiveCodePage},
    errors::{ErrorBody, ErrorCode},
    repos::RepoName,
    runs::Kept,
    times::Timestamp,
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::{ids::RunId, runs::Job};
use serde::de::DeserializeOwned;
use serde_json::json;
use sqlx::{PgPool, types::Uuid};
use time::macros::datetime;

use crate::{
    client::{get, json_post, send},
    conversations::{conversations, folder, is_build, is_hidden, with_token},
    work::Work,
};

const AT: Timestamp = Timestamp(datetime!(2027-01-02 06:00 UTC));

fn changed(path: &str) -> CodePiece {
    CodePiece::Changed {
        at: AT,
        repo: RepoName("ada/poggle".to_owned()),
        file: ChangedFile {
            path: path.to_owned(),
            change: FileChange::Added,
            added: 1,
            removed: 0,
            patch: Some("@@ -0,0 +1 @@\n+{\"kind\":\"end\"}".to_owned()),
        },
    }
}

fn restored(path: &str) -> CodePiece {
    CodePiece::Restored {
        at: AT,
        repo: RepoName("ada/poggle".to_owned()),
        path: path.to_owned(),
    }
}

fn path_of(run: RunId) -> String {
    format!("/api/runs/{}/code", Uuid::from_u128(run.get()))
}

impl Work {
    async fn send_code<T: DeserializeOwned>(
        &self,
        run: RunId,
        position: u64,
        pieces: &[CodePiece],
    ) -> (StatusCode, T) {
        let pieces = pieces.to_vec();
        let part = json!(CodePart { position, pieces });
        let request = with_token(json_post("/api/run/code", &part));
        send(self.core(run, conversations()), request).await
    }

    async fn show(&self, run: RunId, position: u64, pieces: &[CodePiece]) -> u64 {
        let (status, kept): (_, Kept) = self.send_code(run, position, pieces).await;
        assert_eq!(status, StatusCode::OK);
        kept.next
    }

    async fn code(&self, run: RunId, cursor: u64) -> LiveCodePage {
        let path = format!("{}?cursor={cursor}", path_of(run));
        let (status, page) = get(&self.pool, &path).await;
        assert_eq!(status, StatusCode::OK);
        page
    }

    async fn no_code(&self, run: RunId) -> (StatusCode, ErrorCode) {
        let (status, error): (_, ErrorBody) = get(&self.pool, &path_of(run)).await;
        (status, error.code)
    }
}

#[sqlx::test]
async fn a_person_reads_the_code_of_a_build_while_it_changes(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let (_, nothing): (_, LiveCodePage) = get(&work.pool, &path_of(run)).await;
    let empty = LiveCodePage {
        items: Vec::new(),
        next: "0".to_owned(),
        is_current: false,
    };
    assert_eq!(nothing, empty);

    let first = [changed("one"), changed("two")];
    let next = work.show(run, 0, &first).await;
    let page = work.code(run, 0).await;
    assert_eq!(page.items, first);
    assert_eq!(page.next, next.to_string());
    assert!(page.is_current);

    // The same part again, and then the next one.
    assert_eq!(work.show(run, 0, &first).await, next);
    let last = [restored("one"), CodePiece::End];
    work.show(run, next, &last).await;
    assert_eq!(work.code(run, next).await.items, last);
}

#[sqlx::test]
async fn code_is_old_when_core_hears_nothing(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let next = work.show(run, 0, &[changed("one")]).await;
    let name = format!("{}.code.jsonl", Uuid::from_u128(run.get()));
    let long_ago = SystemTime::now()
        .checked_sub(CodePart::SILENCE.saturating_add(Duration::from_secs(1)))
        .unwrap();
    let file = File::options()
        .write(true)
        .open(folder().join(name))
        .unwrap();
    file.set_modified(long_ago).unwrap();
    assert!(!work.code(run, 0).await.is_current);
    // A sign of life.
    assert_eq!(work.show(run, next, &[]).await, next);
    assert!(work.code(run, 0).await.is_current);
    // With the end, its age does not matter.
    work.show(run, next, &[CodePiece::End]).await;
    file.set_modified(long_ago).unwrap();
    assert!(work.code(run, 0).await.is_current);
}

#[sqlx::test]
async fn code_without_an_end_is_old_once_the_run_is_over(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    work.show(run, 0, &[changed("one")]).await;
    work.until_closed().await;
    let page = work.code(run, 0).await;
    assert_eq!(page.items, [changed("one")]);
    assert!(!page.is_current);
}

#[sqlx::test]
async fn nothing_comes_after_the_end(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    refuses(&work, run, 0, &[CodePiece::End, changed("one")]).await;
    let end = work.show(run, 0, &[CodePiece::End]).await;
    refuses(&work, run, end, &[changed("one")]).await;
}

async fn refuses(work: &Work, run: RunId, position: u64, pieces: &[CodePiece]) {
    let (status, _): (_, ErrorBody) = work.send_code(run, position, pieces).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn only_a_build_has_code(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let is_plan = |job: &Job| matches!(job, Job::Plan);
    let plan = work.until_running(is_plan).await;
    refuses_code(&work, plan).await;
    let no_code = (StatusCode::NOT_FOUND, ErrorCode::CodeNotFound);
    assert_eq!(work.no_code(plan).await, no_code);

    let hidden = work.until_running(is_hidden).await;
    refuses_code(&work, hidden).await;
    let not_yet = (StatusCode::CONFLICT, ErrorCode::NotReady);
    assert_eq!(work.no_code(hidden).await, not_yet);

    let review = work
        .until_running(|job| matches!(job, Job::Review { .. }))
        .await;
    refuses_code(&work, review).await;
}

async fn refuses_code(work: &Work, run: RunId) {
    let (status, error): (_, ErrorBody) = work.send_code(run, 0, &[changed("check")]).await;
    let refused = (StatusCode::FORBIDDEN, ErrorCode::NotAllowed);
    assert_eq!((status, error.code), refused);
}

#[sqlx::test]
async fn no_pod_reads_code(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    for (path, status) in [
        (path_of(run), StatusCode::NOT_FOUND),
        ("/api/run/code".to_owned(), StatusCode::METHOD_NOT_ALLOWED),
    ] {
        let request = with_token(Request::get(path).body(Body::empty()).unwrap());
        let (answered, _): (_, ErrorBody) = send(work.core(run, conversations()), request).await;
        assert_eq!(answered, status);
    }
}
