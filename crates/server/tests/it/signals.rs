//! What an open page hears while others work.

use std::{
    convert::Infallible,
    fs::File,
    time::{Duration, SystemTime},
};

use api::{
    code::{CodePart, CodePiece},
    runs::ConversationPart,
    signals::Signal,
};
use axum::{
    Router,
    body::{Body, BodyDataStream},
    http::{Request, StatusCode, header::CONTENT_TYPE},
};
use futures_util::StreamExt as _;
use kernel::ids::{PersonId, RunId};
use serde_json::{Value, json};
use server::{authentication::SignIn, conversations::Limits, github::GitHub, signals::Signals};
use sqlx::{PgPool, types::Uuid};
use tokio::{
    task::JoinHandle,
    time::{advance, pause, resume, timeout},
};
use tower::ServiceExt as _;

use crate::{
    client::{ada, json_post, post, send},
    conversations::{conversations, folder, is_build, limited, text, with_token},
    work::Work,
};

pub(crate) const SOON: Duration = Duration::from_secs(5);
const A_WHILE: Duration = Duration::from_secs(1);

/// Ends with the test.
pub(crate) struct Relay(JoinHandle<Infallible>);

impl Relay {
    pub(crate) fn start(pool: &PgPool, signals: Signals) -> Self {
        let pool = pool.clone();
        Self(tokio::spawn(async move { signals.relay(&pool).await }))
    }
}

impl Drop for Relay {
    fn drop(&mut self) {
        self.0.abort();
    }
}

/// A server with its relay.
pub(crate) struct Listening {
    pub(crate) app: Router,
    _relay: Relay,
}

impl Listening {
    pub(crate) fn with(pool: &PgPool, sign_in: SignIn) -> Self {
        let signals = Signals::default();
        let app = server::people_app(
            pool.clone(),
            sign_in,
            GitHub::default(),
            conversations(),
            signals.clone(),
        );
        Self {
            app,
            _relay: Relay::start(pool, signals),
        }
    }

    /// Returns once Postgres passes signals on.
    async fn page(pool: &PgPool, person: PersonId) -> (Self, Page) {
        let server = Self::with(pool, SignIn::Off(person));
        let mut page = Page::open(&server.app).await;
        // One because the stream starts, and one because the relay does.
        assert_eq!(page.next().await, Some(Signal::Anything));
        assert_eq!(page.next().await, Some(Signal::Anything));
        (server, page)
    }
}

struct Page(BodyDataStream);

impl Page {
    async fn open(app: &Router) -> Self {
        let request = Request::get("/api/signals").body(Body::empty()).unwrap();
        let Ok(response) = app.clone().oneshot(request).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[CONTENT_TYPE], "text/event-stream");
        Self(response.into_body().into_data_stream())
    }

    /// None at the end of the stream.
    async fn next(&mut self) -> Option<Signal> {
        loop {
            let heard = timeout(SOON, self.0.next()).await.unwrap();
            let event = String::from_utf8(heard?.unwrap().to_vec()).unwrap();
            // The others are signs of life.
            if let Some(data) = event.strip_prefix("data: ") {
                return Some(serde_json::from_str(data).unwrap());
            }
        }
    }

    async fn hears_nothing(&mut self) {
        let heard = timeout(A_WHILE, self.0.next()).await;
        assert!(heard.is_err(), "{heard:?}");
    }
}

async fn open_an_issue(pool: &PgPool) -> StatusCode {
    let body = json!({"product": "poggle", "title": "Fold constants"});
    post::<Value>(pool, "/api/issues", &body).await.0
}

const fn id(run: RunId) -> Uuid {
    Uuid::from_u128(run.get())
}

#[sqlx::test]
async fn a_page_hears_of_each_saved_change(pool: PgPool) {
    let person = ada(&pool).await;
    let (_server, mut page) = Listening::page(&pool, person).await;
    assert_eq!(open_an_issue(&pool).await, StatusCode::CREATED);
    assert_eq!(page.next().await, Some(Signal::Saved));
    page.hears_nothing().await;
}

#[sqlx::test]
async fn a_page_hears_what_an_agent_says_and_changes(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let (_server, mut page) = Listening::page(&pool, work.ada).await;

    work.say(run, 0, &[text("a/b.jsonl", "{}\n")]).await;
    assert_eq!(page.next().await, Some(Signal::Saved));
    let words = Some(Signal::Conversation { run: id(run) });
    assert_eq!(page.next().await, words);

    let code = Some(Signal::Code { run: id(run) });
    // Core hears of this build for the first time.
    send_code(&work, run, &[]).await;
    assert_eq!(page.next().await, code);
    send_code(&work, run, &[]).await;
    page.hears_nothing().await;
    send_code(&work, run, &[CodePiece::End]).await;
    assert_eq!(page.next().await, code);
}

#[sqlx::test]
async fn a_page_hears_that_core_refused_the_first_words(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    let (_server, mut page) = Listening::page(&pool, work.ada).await;
    let part = ConversationPart {
        position: 0,
        pieces: vec![text("a/b.jsonl", "{}\n")],
    };
    let full_disk = Limits {
        free_disk: u64::MAX,
        ..Limits::default()
    };
    work.say_in_vain(run, limited(full_disk), &part).await;
    assert_eq!(page.next().await, Some(Signal::Saved));
}

async fn send_code(work: &Work, run: RunId, pieces: &[CodePiece]) {
    let pieces = pieces.to_vec();
    let part = json!(CodePart {
        position: 0,
        pieces
    });
    let request = with_token(json_post("/api/run/code", &part));
    let (status, _): (_, Value) = send(work.core(run, conversations()), request).await;
    assert_eq!(status, StatusCode::OK);
}

#[sqlx::test]
async fn a_page_hears_when_a_build_goes_silent(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_build).await;
    send_code(&work, run, &[]).await;
    let (_server, mut page) = Listening::page(&pool, work.ada).await;
    let file = folder().join(format!("{}.code.jsonl", id(run)));
    let long_ago = SystemTime::now().checked_sub(CodePart::SILENCE).unwrap();
    let file = File::options().write(true).open(file).unwrap();
    file.set_modified(long_ago).unwrap();
    pause();
    advance(CodePart::SILENCE).await;
    resume();
    let code = Some(Signal::Code { run: id(run) });
    assert_eq!(page.next().await, code);
    // A sign of life.
    send_code(&work, run, &[]).await;
    assert_eq!(page.next().await, code);
}

/// Postgres checks it at the commit, which is later than every write.
#[sqlx::test]
async fn nobody_hears_of_a_change_that_was_not_saved(pool: PgPool) {
    let person = ada(&pool).await;
    for statement in [
        "create function refuse() returns trigger language plpgsql as
            $$ begin raise exception 'refused'; end $$",
        "create constraint trigger refuse after insert on event
            deferrable initially deferred for each row execute function refuse()",
    ] {
        sqlx::query(statement).execute(&pool).await.unwrap();
    }
    let (_server, mut page) = Listening::page(&pool, person).await;
    assert_eq!(
        open_an_issue(&pool).await,
        StatusCode::INTERNAL_SERVER_ERROR
    );
    page.hears_nothing().await;
}

#[sqlx::test]
async fn a_page_reads_everything_again_after_the_database_was_away(pool: PgPool) {
    let person = ada(&pool).await;
    let (_server, mut page) = Listening::page(&pool, person).await;
    let ended: bool = sqlx::query_scalar(
        "select bool_and(pg_terminate_backend(pid)) from pg_stat_activity
        where datname = current_database() and query ilike 'listen%'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(ended);
    assert_eq!(page.next().await, Some(Signal::Anything));
    open_an_issue(&pool).await;
    assert_eq!(page.next().await, Some(Signal::Saved));
}

#[sqlx::test]
async fn a_stream_ends_after_five_minutes(pool: PgPool) {
    let person = ada(&pool).await;
    let (_server, mut page) = Listening::page(&pool, person).await;
    pause();
    advance(Duration::from_mins(5)).await;
    resume();
    assert_eq!(page.next().await, None);
}
