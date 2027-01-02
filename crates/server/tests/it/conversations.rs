//! What core keeps of the words of agents, and who can read it.

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
    slice,
    sync::Arc,
    time::Duration,
};

use api::{
    changes::ChangeDetails,
    checks::FilePath,
    errors::{ErrorBody, ErrorCode},
    runs::{
        ConversationPage, ConversationPart, ConversationPiece, Kept, Run, RunConversation,
        RunStatus,
    },
};
use axum::{
    Router,
    body::Body,
    http::{HeaderValue, Request, StatusCode, header::AUTHORIZATION},
};
use kernel::{ids::RunId, issues::IssueState, runs::Job, steps::Step};
use serde_json::{Value, json};
use server::{
    conversations::{Conversations, Limits},
    github::GitHub,
    products::Products,
    signals::Signals,
};
use sqlx::{PgPool, types::Uuid};
use tokio::time::{sleep, timeout};

use crate::{
    atif,
    client::{enroll, get, get_as, json_post, send},
    tokens::{Known, OF_CORE, ProductAt},
    work::Work,
};

const MAIN: &str = "-pod/session.jsonl";
const LARGE: &str = "-pod/session/tool-results/toolu_1.txt";

/// The tests share it, because each run has its own file.
pub(crate) fn folder() -> PathBuf {
    Path::new(env!("CARGO_TARGET_TMPDIR")).join("conversations")
}

/// Also on a machine with a full disk.
pub(crate) fn conversations() -> Conversations {
    limited(Limits {
        free_disk: 0,
        ..Limits::default()
    })
}

pub(crate) fn limited(limits: Limits) -> Conversations {
    Conversations::open(folder(), limits).unwrap()
}

pub(crate) fn text(file: &str, text: &str) -> ConversationPiece {
    ConversationPiece::Text {
        file: FilePath::try_from(file.to_owned()).unwrap(),
        text: text.to_owned(),
    }
}

const fn is_plan(job: &Job) -> bool {
    matches!(job, Job::Plan)
}

pub(crate) const fn is_build(job: &Job) -> bool {
    matches!(job, Job::Build { .. })
}

pub(crate) const fn is_hidden(job: &Job) -> bool {
    matches!(job, Job::WriteChecks { .. })
}

pub(crate) fn file_of(run: RunId) -> PathBuf {
    folder().join(format!("{}.jsonl", Uuid::from_u128(run.get())))
}

pub(crate) fn path_of(run: RunId) -> String {
    format!("/api/runs/{}/conversation", Uuid::from_u128(run.get()))
}

pub(crate) fn with_token(mut request: Request<Body>) -> Request<Body> {
    let value = HeaderValue::try_from(format!("Bearer {OF_CORE}")).unwrap();
    request.headers_mut().insert(AUTHORIZATION, value);
    request
}

impl Work {
    /// The side for pods, after a start with these conversations.
    pub(crate) fn core(&self, run: RunId, conversations: Conversations) -> Router {
        self.core_with(&self.pool, run, conversations, Signals::default())
    }

    pub(crate) fn core_with(
        &self,
        pool: &PgPool,
        run: RunId,
        conversations: Conversations,
        signals: Signals,
    ) -> Router {
        server::pods_app(
            pool.clone(),
            Arc::new(Known::of(run)),
            Arc::new(ProductAt(None)),
            Products::from_iter([self.product.clone()]),
            GitHub::default(),
            conversations,
            signals,
        )
    }

    pub(crate) async fn say_in_vain(
        &self,
        run: RunId,
        conversations: Conversations,
        part: &ConversationPart,
    ) -> (StatusCode, ErrorBody) {
        let request = json_post("/api/run/conversation", &json!(part));
        send(self.core(run, conversations), with_token(request)).await
    }

    /// To a core that has just started. Returns where the next part starts.
    pub(crate) async fn say(&self, run: RunId, position: u64, pieces: &[ConversationPiece]) -> u64 {
        self.say_to(conversations(), run, position, pieces).await
    }

    pub(crate) async fn say_to(
        &self,
        conversations: Conversations,
        run: RunId,
        position: u64,
        pieces: &[ConversationPiece],
    ) -> u64 {
        let pieces = pieces.to_vec();
        let part = json!(ConversationPart { position, pieces });
        let request = with_token(json_post("/api/run/conversation", &part));
        let (status, kept): (_, Kept) = send(self.core(run, conversations), request).await;
        assert_eq!(status, StatusCode::OK);
        kept.next
    }

    async fn heard(&self, run: RunId) -> Vec<ConversationPiece> {
        let mut pieces = Vec::new();
        let mut query = "limit=7".to_owned();
        loop {
            let path = format!("{}?{query}", path_of(run));
            let (status, page): (_, ConversationPage) = get(&self.pool, &path).await;
            assert_eq!(status, StatusCode::OK);
            if page.items.is_empty() {
                return pieces;
            }
            // None of them is broken.
            let items: Vec<_> = serde_json::from_value(json!(page.items)).unwrap();
            pieces.extend(items);
            query = format!("limit=7&cursor={}", page.next);
        }
    }

    async fn unheard(&self, run: RunId) -> (StatusCode, ErrorCode) {
        let (status, error): (_, ErrorBody) = get(&self.pool, &path_of(run)).await;
        (status, error.code)
    }

    async fn details(&self, run: RunId) -> Run {
        let path = format!("/api/issues/{}/change", self.issue);
        let (_, details): (_, ChangeDetails) = get(&self.pool, &path).await;
        let id = Uuid::from_u128(run.get());
        let mut runs = details.runs.into_iter();
        runs.find(|one| one.id == id).unwrap()
    }

    async fn kept(&self, run: RunId) -> RunConversation {
        self.details(run).await.conversation.unwrap()
    }

    async fn is_incomplete(&self, run: RunId) -> bool {
        matches!(self.kept(run).await, RunConversation::Incomplete { .. })
    }

    pub(crate) async fn until_closed(&mut self) {
        self.run_until(|step| *step == Step::Advance(IssueState::Closed))
            .await;
    }
}

#[sqlx::test]
async fn a_person_reads_a_build_while_it_works_and_after_it(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    assert_eq!(work.kept(run).await, RunConversation::Missing);
    let missing = (StatusCode::NOT_FOUND, ErrorCode::ConversationNotFound);
    assert_eq!(work.unheard(run).await, missing);

    let first = text(MAIN, "{\"prompt\":\"Fold \\\"constants\\\"\"}\n");
    let next = work.say(run, 0, slice::from_ref(&first)).await;
    assert_eq!(work.heard(run).await, slice::from_ref(&first));
    assert!(work.is_incomplete(run).await);

    let rest = [text(LARGE, "a\nb"), ConversationPiece::End];
    let bytes = work.say(run, next, &rest).await;
    let [large, end] = rest;
    assert_eq!(work.heard(run).await, [first, large, end]);
    let more = ConversationPart {
        position: bytes,
        pieces: vec![ConversationPiece::End],
    };
    let (status, _) = work.say_in_vain(run, conversations(), &more).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let details = work.details(run).await;
    let whole = RunConversation::Complete { bytes };
    assert_eq!(details.conversation, Some(whole));
    assert_eq!(bytes, fs::metadata(file_of(run)).unwrap().len());

    let (_, page): (_, Value) = get(&work.pool, &format!("{}?limit=1", path_of(run))).await;
    let written = "{\"prompt\":\"Fold \\\"constants\\\"\"}\n";
    let item = json!({"kind": "text", "file": MAIN, "text": written});
    assert_eq!(page, json!({"items": [item], "next": next.to_string()}));
}

#[sqlx::test]
async fn parts_that_come_twice_or_half_are_kept_once_and_in_order(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let all: Vec<_> = (0..60)
        .map(|number| text(MAIN, &format!("line {number} \u{1F600}\n")))
        .collect();
    let (mut position, mut taken) = (0, 0_usize);
    let mut steps = Vec::new();
    while taken < all.len() {
        let [count, ending, lost, ..] = Uuid::new_v4().into_bytes();
        steps.push((count % 9, ending % 3, lost));
        let end = all.len().min(taken.saturating_add(usize::from(count % 9)));
        // Each part reaches a core that has just started.
        let next = work.say(run, position, &all[taken..end]).await;
        match ending % 3 {
            // The answer got lost, so the next part starts at the same place.
            0 => {}
            // Core stopped while it was writing.
            1 => {
                let file = fs::File::options().write(true).open(file_of(run)).unwrap();
                let size = file.metadata().unwrap().len();
                let left = size.saturating_sub(lost.into()).max(position);
                file.set_len(left).unwrap();
                let heard = work.heard(run).await;
                assert_eq!(heard, all[..heard.len()], "{steps:?}");
            }
            _ => (position, taken) = (next, end),
        }
    }
    assert_eq!(work.heard(run).await, all, "{steps:?}");
}

/// An agent can read the token of its run, so it can send parts before `geo` does.
#[sqlx::test]
async fn a_part_that_differs_from_what_core_has_is_refused(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let other = [text(MAIN, "x\n")];
    let end = work.say(run, 0, &other).await;
    let part = |position, text| ConversationPart {
        position,
        pieces: vec![text],
    };
    for late in [
        part(0, text(MAIN, "the prompt\n")),
        part(1, text(MAIN, "the prompt\n")),
        part(end, text(&format!("{}.jsonl", "x".repeat(2000)), "x\n")),
        ConversationPart {
            position: end,
            pieces: vec![ConversationPiece::End, text(MAIN, "more\n")],
        },
        part(
            end,
            text(MAIN, &"x".repeat(ConversationPiece::MAX_TEXT_BYTES + 1)),
        ),
    ] {
        let (status, error) = work.say_in_vain(run, conversations(), &late).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{}", error.message);
    }
    assert_eq!(work.heard(run).await, other);
}

#[sqlx::test]
async fn a_run_cannot_keep_core_busy_with_parts(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let core = work.core(run, conversations());
    let file = fs::File::create(file_of(run)).unwrap();
    file.lock().unwrap();
    let part = json!(ConversationPart {
        position: 0,
        pieces: vec![text(MAIN, "one\n")],
    });
    let ask = || {
        let request = with_token(json_post("/api/run/conversation", &part));
        let answer = send::<ErrorBody>(core.clone(), request);
        timeout(Duration::from_millis(500), answer)
    };
    // They go on in core after the caller left.
    for _ in 0..3 {
        ask().await.unwrap_err();
    }
    let (status, _) = ask().await.unwrap();
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);

    // The question for messages waits for its turn instead.
    let request = Request::get("/api/run/messages").body(Body::empty());
    let answer = tokio::spawn(send::<Value>(core.clone(), with_token(request.unwrap())));
    sleep(Duration::from_millis(500)).await;
    assert!(!answer.is_finished());
    file.unlock().unwrap();
    let answer = timeout(Duration::from_secs(5), answer).await;
    assert_eq!(answer.unwrap().unwrap().0, StatusCode::OK);
}

#[sqlx::test]
async fn a_part_after_a_gap_is_refused(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let next = work.say(run, 0, &[text(MAIN, "one\n")]).await;
    let late = ConversationPart {
        position: next.saturating_add(1),
        pieces: vec![ConversationPiece::End],
    };
    let (status, error) = work.say_in_vain(run, conversations(), &late).await;
    assert_eq!(
        (status, error.code),
        (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest)
    );
    assert_eq!(work.heard(run).await, [text(MAIN, "one\n")]);
    for cursor in [1, next.saturating_add(1), next.saturating_add(1000)] {
        let path = format!("{}?cursor={cursor}", path_of(run));
        let refused: (_, ErrorBody) = get(&work.pool, &path).await;
        assert_eq!(refused.0, StatusCode::BAD_REQUEST, "{cursor}");
        assert_eq!(refused.1.code, ErrorCode::InvalidRequest);
    }
}

const LIMITS: &str = "conversations::core_takes_no_more_above_a_limit_and_keeps_what_it_has";

#[sqlx::test]
#[ignore = "core_logs_the_reason_of_each_limit runs it, to see its log"]
async fn core_takes_no_more_above_a_limit_and_keeps_what_it_has(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let one = [text(MAIN, "one\n")];
    let position = work.say(run, 0, &one).await;
    let more = ConversationPart {
        position,
        pieces: vec![text(MAIN, "two\n")],
    };
    let long_run = Limits {
        of_run: position,
        free_disk: 0,
    };
    let full_disk = Limits {
        free_disk: u64::MAX,
        ..Limits::default()
    };
    for (limits, reason) in [
        (long_run, "core keeps at most "),
        (full_disk, " bytes of the disk are free"),
    ] {
        let (status, error) = work.say_in_vain(run, limited(limits), &more).await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(error.code, ErrorCode::ConversationFull);
        assert!(error.message.contains(reason), "{}", error.message);
        // What it has can come again.
        let again = ConversationPart {
            position: 0,
            pieces: one.to_vec(),
        };
        let request = with_token(json_post("/api/run/conversation", &json!(again)));
        let taken: (_, Kept) = send(work.core(run, limited(limits)), request).await;
        assert_eq!(taken, (StatusCode::OK, Kept { next: position }));
    }
    assert_eq!(work.heard(run).await, one);
    assert!(work.is_incomplete(run).await);
}

#[test]
fn core_logs_the_reason_of_each_limit() {
    let output = Command::new(env::current_exe().unwrap())
        .args(["--exact", LIMITS, "--ignored", "--nocapture"])
        .output()
        .unwrap();
    let log = String::from_utf8(output.stderr).unwrap();
    assert!(output.status.success(), "{log}");
    let result = String::from_utf8(output.stdout).unwrap();
    assert!(result.contains(" 1 passed"), "{result}");
    for reason in [": core keeps at most ", ", and core leaves "] {
        let is_named = |line: &str| line.starts_with("run ") && line.contains(reason);
        assert_eq!(
            log.lines().filter(|line| is_named(line)).count(),
            1,
            "{log}"
        );
    }
}

#[sqlx::test]
async fn a_run_that_core_refused_from_the_start_is_incomplete(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let limits = Limits {
        free_disk: u64::MAX,
        ..Limits::default()
    };
    let part = ConversationPart {
        position: 0,
        pieces: vec![text(MAIN, "one\n")],
    };
    work.say_in_vain(run, limited(limits), &part).await;
    let nothing = RunConversation::Incomplete { bytes: 0 };
    assert_eq!(work.details(run).await.conversation, Some(nothing));
}

#[sqlx::test]
async fn what_reached_core_stays_when_the_pod_is_gone_or_late(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let said = [text(MAIN, "one\n")];
    let killed = work.until_running(is_plan).await;
    work.say(killed, 0, &said).await;
    work.seen.remove(&killed);
    let late = work.until_running(is_plan).await;
    work.say(late, 0, &said).await;
    work.now = work.now.plus(Duration::from_hours(24));
    work.run_until(|step| matches!(step, Step::End(..))).await;
    for run in [killed, late] {
        assert_eq!(work.details(run).await.status, RunStatus::Broken);
        assert!(work.is_incomplete(run).await);
        assert_eq!(work.heard(run).await, said);
        let end = ConversationPart {
            position: 0,
            pieces: vec![ConversationPiece::End],
        };
        let (status, error) = work.say_in_vain(run, conversations(), &end).await;
        assert_eq!(
            (status, error.code),
            (StatusCode::CONFLICT, ErrorCode::RunEnded)
        );
    }
}

#[sqlx::test]
async fn hidden_checks_stay_hidden_until_the_issue_is_closed(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let hidden = work.until_running(is_hidden).await;
    let secret = [text(MAIN, "SECRET\n"), ConversationPiece::End];
    let bytes = work.say(hidden, 0, &secret).await;
    let not_yet = (StatusCode::CONFLICT, ErrorCode::NotReady);
    assert_eq!(work.unheard(hidden).await, not_yet);
    let details = work.details(hidden).await;
    let kept = RunConversation::Hidden { bytes };
    assert_eq!(details.conversation, Some(kept));
    assert_eq!(details.agent.unwrap().model, "claude-checker");
    assert_eq!(details.model_answered, None);

    work.until_closed().await;
    assert_eq!(work.heard(hidden).await, secret);
    let closed = work.details(hidden).await;
    let whole = RunConversation::Complete { bytes };
    assert_eq!(closed.conversation, Some(whole));
    assert_eq!(closed.agent.unwrap().model, "claude-checker");
    assert_eq!(closed.model_answered.as_deref(), Some("some-model"));

    // Nor does a builder get it now.
    work.issue = work.another_issue().await;
    let builder = work.until_running(is_build).await;
    no_pod_reads(&work, builder, hidden).await;
}

#[sqlx::test]
async fn a_pod_cannot_read_its_own_conversation(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    work.say(run, 0, &[text(MAIN, "one\n")]).await;
    no_pod_reads(&work, run, run).await;
}

async fn no_pod_reads(work: &Work, pod: RunId, run: RunId) {
    for (path, status) in [
        (path_of(run), StatusCode::NOT_FOUND),
        (atif::path_of(run), StatusCode::NOT_FOUND),
        ("/api/run/atif".to_owned(), StatusCode::NOT_FOUND),
        (
            "/api/run/conversation".to_owned(),
            StatusCode::METHOD_NOT_ALLOWED,
        ),
    ] {
        let request = with_token(Request::get(path).body(Body::empty()).unwrap());
        let (answered, _): (_, ErrorBody) = send(work.core(pod, conversations()), request).await;
        assert_eq!(answered, status);
    }
}

#[sqlx::test]
async fn a_conversation_is_kept_when_its_issue_closes(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let said = [text(MAIN, "one\n"), ConversationPiece::End];
    work.say(run, 0, &said).await;
    work.until_closed().await;
    assert_eq!(work.heard(run).await, said);
}

#[sqlx::test]
async fn a_run_of_another_product_does_not_exist_for_a_person(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    work.say(run, 0, &[text(MAIN, "one\n")]).await;
    let eve = enroll(&work.pool, "eve").await;
    for path in [path_of(run), path_of(RunId::new(7))] {
        let (status, error): (_, ErrorBody) = get_as(&work.pool, eve, &path).await;
        assert_eq!(
            (status, error.code),
            (StatusCode::NOT_FOUND, ErrorCode::RunNotFound)
        );
    }
}
