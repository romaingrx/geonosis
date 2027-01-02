//! Signs people in with a browser that keeps cookies, against a stand-in for GitHub.

#![expect(clippy::indexing_slicing, reason = "helpers of these tests fail them")]

use std::{collections::BTreeMap, fmt::Write as _, path::Path, sync::Arc, time::Duration};

use api::{
    errors::{ErrorBody, ErrorCode},
    sessions::{Session, SignInWay},
};
use auth::ClientSecret;
use axum::{
    Router,
    body::Body,
    http::{
        HeaderMap, HeaderName, Method, Request, StatusCode,
        header::{COOKIE, HOST, LOCATION, ORIGIN, SET_COOKIE},
    },
};
use base64ct::{Base64UrlUnpadded, Encoding as _};
use reqwest::Url;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use server::{
    authentication::SignIn,
    github::{GitHub, GitHubApp},
    people::{self, Login},
    signals::Signals,
};
use sha2::{Digest as _, Sha256};
use sqlx::{AssertSqlSafe, PgPool};
use tokio::time::timeout;
use tower::ServiceExt as _;

use crate::{
    client::{ada, enroll, json_post, key, on_github, people_app, send},
    contract::contract,
    conversations::conversations,
    git_host::{CLIENT_SECRET, GitHost, Trouble, USER_TOKEN},
    github::KEY,
    work::repo,
};

const ADA: u64 = 7;
const STRANGER: u64 = 99;
const PAGE: &str = "127.0.0.1:5173";
const SESSION: &str = "geonosis_session";

/// Geonosis with sign-in, which knows the account of Ada.
struct Site {
    host: GitHost,
    app: Router,
    pool: PgPool,
}

impl Site {
    async fn new(pool: PgPool) -> Self {
        Self::with_secret(pool, CLIENT_SECRET).await
    }

    async fn with_secret(pool: PgPool, secret: &str) -> Self {
        let host = GitHost::new(&[&repo()], &KEY).await;
        let app = GitHubApp::connect(&host.address, 42, &KEY).await.unwrap();
        let sign_in = app
            .sign_in(&host.address, ClientSecret::new(secret.to_owned()))
            .unwrap();
        let login = Login::parse("ada").unwrap();
        ada(&pool).await;
        people::enroll_account(&pool, &login, &on_github("7"))
            .await
            .unwrap();
        Self {
            host,
            app: server::people_app(
                pool.clone(),
                SignIn::GitHub(Arc::new(sign_in)),
                GitHub::default(),
                conversations(),
                Signals::default(),
            ),
            pool,
        }
    }

    fn browser(&self) -> Browser {
        Browser {
            app: self.app.clone(),
            cookies: BTreeMap::new(),
        }
    }

    /// A browser on which Ada signed in.
    async fn signed_in(&self) -> Browser {
        let mut browser = self.browser();
        let page = browser.start("/").await;
        let end = browser.follow(&self.host.allow(&page, ADA)).await;
        assert_eq!(end, "/");
        browser
    }

    /// People and sessions.
    async fn counts(&self) -> (i64, i64) {
        sqlx::query_as("select (select count(*) from person), (select count(*) from session)")
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }

    /// Every row of every table.
    async fn rows(&self) -> String {
        let tables: Vec<String> =
            sqlx::query_scalar("select tablename::text from pg_tables where schemaname = 'public'")
                .fetch_all(&self.pool)
                .await
                .unwrap();
        let mut all = String::new();
        for table in tables {
            let query = format!("select coalesce(string_agg(t::text, ' '), '') from \"{table}\" t");
            let rows: String = sqlx::query_scalar(AssertSqlSafe(query))
                .fetch_one(&self.pool)
                .await
                .unwrap();
            all.push_str(&rows);
        }
        all
    }

    async fn age(&self, days: i32) {
        sqlx::query("update session set used_at = used_at - make_interval(days => $1)")
            .bind(days)
            .execute(&self.pool)
            .await
            .unwrap();
    }
}

#[derive(Clone)]
struct Browser {
    app: Router,
    /// The path and the value of each one.
    cookies: BTreeMap<String, (String, String)>,
}

impl Browser {
    fn cookie_header(&self, path: &str) -> String {
        let sent = self
            .cookies
            .iter()
            .filter(|(_, (of_path, _))| path.starts_with(of_path.as_str()));
        sent.map(|(name, (_, value))| format!("{name}={value}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    fn request(&self, method: &Method, path: &str) -> Request<Body> {
        let mut request = Request::builder().method(method).uri(path);
        request = request.header(HOST, PAGE);
        let cookies = self.cookie_header(path);
        if !cookies.is_empty() {
            request = request.header(COOKIE, cookies);
        }
        request.body(Body::empty()).unwrap()
    }

    async fn send<T: DeserializeOwned>(&self, method: &Method, path: &str) -> (StatusCode, T) {
        send(self.app.clone(), self.request(method, path)).await
    }

    async fn who(&self) -> Option<String> {
        let (status, body): (_, Value) = self.send(&Method::GET, "/api/session").await;
        (status == StatusCode::OK).then(|| body["login"].as_str().unwrap().to_owned())
    }

    fn keep(&mut self, headers: &HeaderMap) {
        for cookie in headers.get_all(SET_COOKIE) {
            let text = cookie.to_str().unwrap();
            let (name, rest) = text.split_once('=').unwrap();
            let mut parts = rest.split("; ");
            let value = parts.next().unwrap().to_owned();
            let attributes: Vec<_> = parts.collect();
            for needed in ["HttpOnly", "SameSite=Lax"] {
                assert!(attributes.contains(&needed), "{text}");
            }
            let path = attributes.iter().find_map(|one| one.strip_prefix("Path="));
            if attributes.contains(&"Max-Age=0") {
                self.cookies.remove(name);
            } else {
                let kept = (path.unwrap().to_owned(), value);
                self.cookies.insert(name.to_owned(), kept);
            }
        }
    }

    /// Where it goes next.
    async fn go(&mut self, path: &str, host: &str) -> String {
        let mut request = self.request(&Method::GET, path);
        request.headers_mut().insert(HOST, host.parse().unwrap());
        let Ok(response) = self.app.clone().oneshot(request).await;
        assert_eq!(response.status(), StatusCode::SEE_OTHER, "{path}");
        self.keep(response.headers());
        response.headers()[LOCATION].to_str().unwrap().to_owned()
    }

    /// The page of GitHub that asks the person.
    async fn start(&mut self, return_to: &str) -> String {
        let start = address("/api/session/github", &[("return_to", return_to)]);
        self.go(&start, PAGE).await
    }

    async fn follow(&mut self, back: &Url) -> String {
        assert_eq!(back.authority(), PAGE);
        let path = back.as_str().strip_prefix(&format!("http://{PAGE}"));
        self.go(path.unwrap(), PAGE).await
    }
}

fn address(path: &str, query: &[(&str, &str)]) -> String {
    let url = Url::parse_with_params(&format!("http://{PAGE}{path}"), query).unwrap();
    format!("{}?{}", url.path(), url.query().unwrap())
}

fn problem(name: &str, return_to: &str) -> String {
    let query = [("problem", name), ("return_to", return_to)];
    format!("http://{PAGE}{}", address("/sign-in", &query))
}

/// Each method and path of the contract that people can call, except the two that sign in.
fn for_people() -> Vec<(Method, String)> {
    let contract = contract();
    let paths = contract["paths"].as_object().unwrap();
    let for_pods = ["/api/run", "/api/gateway", "/api/session/github"];
    let mut all = Vec::new();
    for (path, item) in paths {
        if for_pods
            .iter()
            .any(|start| Path::new(path).starts_with(start))
        {
            continue;
        }
        let filled: Vec<_> = path
            .split('/')
            .map(|part| if part.starts_with('{') { "1" } else { part })
            .collect();
        for method in item.as_object().unwrap().keys() {
            let method = method.to_uppercase().parse().unwrap();
            all.push((method, filled.join("/")));
        }
    }
    assert!(all.contains(&(Method::POST, "/api/issues".to_owned())));
    assert!(all.contains(&(Method::DELETE, "/api/session".to_owned())));
    assert!(all.contains(&(Method::GET, "/api/runs/1/conversation".to_owned())));
    all
}

#[sqlx::test]
async fn nobody_gets_data_before_they_sign_in(pool: PgPool) {
    let site = Site::new(pool).await;
    let mut guess = site.browser();
    let token = ("/api".to_owned(), "a".repeat(43));
    guess.cookies.insert(SESSION.to_owned(), token);
    for browser in [site.browser(), guess] {
        for (method, path) in for_people() {
            let (status, error): (_, ErrorBody) = browser.send(&method, &path).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {path}");
            assert_eq!(error.code, ErrorCode::NotSignedIn, "{method} {path}");
        }
    }
}

#[sqlx::test]
async fn a_known_account_signs_in_and_lands_on_the_wanted_page(pool: PgPool) {
    let site = Site::new(pool).await;
    for page in ["/issues/1", "/map?product=a%20b&part=x;y#end"] {
        let mut browser = site.browser();
        let at_github = browser.start(page).await;
        let back = site.host.allow(&at_github, ADA);
        assert_eq!(back.path(), "/api/session/github/callback");
        assert_eq!(browser.follow(&back).await, page);
        let (status, session) = browser.send::<Session>(&Method::GET, "/api/session").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(session.login, "ada");
        assert_eq!(session.way, SignInWay::Github);
        assert_eq!(browser.cookies.len(), 1);
    }
}

#[sqlx::test]
async fn the_account_counts_and_not_the_login(pool: PgPool) {
    let site = Site::new(pool).await;
    // The stand-in gives each account the login `anything`. Somebody else here has it.
    enroll(&site.pool, "anything").await;
    let mut browser = site.browser();
    let page = browser.start("/").await;
    browser.follow(&site.host.allow(&page, ADA)).await;
    assert_eq!(browser.who().await.as_deref(), Some("ada"));

    let mut stranger = site.browser();
    let question = stranger.start("/issues").await;
    let end = stranger.follow(&site.host.allow(&question, STRANGER)).await;
    assert_eq!(end, problem("no_access", "/issues"));
}

#[sqlx::test]
async fn an_unknown_account_changes_nothing(pool: PgPool) {
    let site = Site::new(pool).await;
    let before = site.rows().await;
    let mut browser = site.browser();
    let page = browser.start("/issues").await;
    let end = browser.follow(&site.host.allow(&page, STRANGER)).await;
    assert_eq!(end, problem("no_access", "/issues"));
    assert_eq!(browser.who().await, None);
    assert!(browser.cookies.is_empty());
    assert_eq!(site.counts().await, (1, 0));
    assert_eq!(site.rows().await, before);
}

#[sqlx::test]
async fn an_answer_that_this_browser_did_not_ask_for_signs_nobody_in(pool: PgPool) {
    let site = Site::new(pool).await;
    let expired = problem("expired", "/issues");
    let change = |back: &Url, state: Option<&str>| {
        let mut changed = back.clone();
        let code = back.query_pairs().find(|(name, _)| name == "code").unwrap();
        changed
            .query_pairs_mut()
            .clear()
            .append_pair("code", &code.1);
        if let Some(state) = state {
            changed.query_pairs_mut().append_pair("state", state);
        }
        changed
    };
    for state in [Some("guess"), Some(""), None] {
        let mut browser = site.browser();
        let page = browser.start("/issues").await;
        let back = site.host.allow(&page, ADA);
        assert_eq!(browser.follow(&change(&back, state)).await, expired);
        assert_eq!(browser.who().await, None);
        // The question is gone, so the true answer comes too late.
        assert_eq!(browser.follow(&back).await, problem("expired", "/"));
    }

    // Somebody else sends a link with their own answer.
    let mut other = site.browser();
    let page = other.start("/issues").await;
    let back = site.host.allow(&page, ADA);
    let mut victim = site.browser();
    assert_eq!(victim.follow(&back).await, problem("expired", "/"));
    victim.start("/issues").await;
    assert_eq!(victim.follow(&back).await, expired);
    assert_eq!(site.counts().await, (1, 0));
}

#[sqlx::test]
async fn an_answer_counts_once(pool: PgPool) {
    let site = Site::new(pool).await;
    let mut browser = site.browser();
    let page = browser.start("/issues").await;
    let back = site.host.allow(&page, ADA);
    let mut copy = browser.clone();
    assert_eq!(browser.follow(&back).await, "/issues");
    assert_eq!(browser.follow(&back).await, problem("expired", "/"));
    // Also for who kept the cookie, because GitHub takes each code once.
    let end = copy.follow(&back).await;
    assert_eq!(end, problem("github_failed", "/issues"));
    assert_eq!(copy.who().await, None);
    assert_eq!(site.counts().await, (1, 1));
}

#[sqlx::test]
async fn a_person_who_says_no_is_told_so(pool: PgPool) {
    let site = Site::new(pool).await;
    for (error, name) in [
        ("access_denied", "cancelled"),
        ("redirect_uri_mismatch", "github_failed"),
    ] {
        let mut browser = site.browser();
        let page = Url::parse(&browser.start("/issues").await).unwrap();
        let (_, state) = page.query_pairs().find(|(key, _)| key == "state").unwrap();
        let query = [("error", error), ("state", &*state)];
        let back = address("/api/session/github/callback", &query);
        assert_eq!(browser.go(&back, PAGE).await, problem(name, "/issues"));
    }
}

#[sqlx::test]
async fn a_page_of_another_website_becomes_the_first_page(pool: PgPool) {
    let site = Site::new(pool).await;
    for wanted in [
        "https://evil.example",
        "//evil.example/issues",
        "/\\evil.example/issues",
        "/\t/evil.example",
        "/.//evil.example",
        "\\\\evil.example",
        "javascript:alert(1)",
        "evil",
        "",
        "/api/session/github",
    ] {
        let mut browser = site.browser();
        let page = browser.start(wanted).await;
        let end = browser.follow(&site.host.allow(&page, ADA)).await;
        assert_eq!(end, "/", "{wanted:?}");
    }

    // Another program on this machine can write the cookie of a browser.
    let mut browser = site.browser();
    let page = browser.start("/PLANTED").await;
    let (_, question) = browser.cookies.get_mut("geonosis_sign_in").unwrap();
    assert!(question.contains("%2FPLANTED"), "{question}");
    *question = question.replace("%2FPLANTED", "%2F%2Fevil.example");
    let end = browser.follow(&site.host.allow(&page, ADA)).await;
    assert_eq!(end, "/");
}

#[sqlx::test]
async fn without_sign_in_the_way_to_github_leads_to_the_page(pool: PgPool) {
    let person = ada(&pool).await;
    let mut browser = Browser {
        app: people_app(pool, person),
        cookies: BTreeMap::new(),
    };
    for (wanted, end) in [("/issues", "/issues"), ("/.//evil.example", "/")] {
        let start = address("/api/session/github", &[("return_to", wanted)]);
        assert_eq!(browser.go(&start, PAGE).await, end);
    }
}

#[sqlx::test]
async fn localhost_leads_to_the_address_that_github_knows(pool: PgPool) {
    let site = Site::new(pool).await;
    let mut browser = site.browser();
    let start = address("/api/session/github", &[("return_to", "/issues")]);
    let next = browser.go(&start, "localhost:5173").await;
    assert_eq!(next, format!("http://{PAGE}{start}"));
    assert!(browser.cookies.is_empty());
}

#[sqlx::test]
async fn another_website_cannot_write_with_the_cookie(pool: PgPool) {
    let site = Site::new(pool).await;
    let browser = site.signed_in().await;
    let before = site.rows().await;
    let writes = || {
        let writes = for_people().into_iter();
        writes.filter(|(method, _)| method != Method::GET)
    };
    assert!(writes().count() > 3);
    for (name, value) in [
        ("sec-fetch-site", "cross-site"),
        // A page on another port of this machine.
        ("sec-fetch-site", "same-site"),
        (ORIGIN.as_str(), "http://127.0.0.1:9999"),
        (ORIGIN.as_str(), "https://evil.example"),
        (ORIGIN.as_str(), "null"),
    ] {
        for (method, path) in writes() {
            let mut request = browser.request(&method, &path);
            request.headers_mut().insert(name, value.parse().unwrap());
            let (status, error): (_, ErrorBody) = send(site.app.clone(), request).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{method} {path} {value}");
            assert_eq!(error.message, "a page of another website sent this");
        }
    }
    assert_eq!(site.rows().await, before);

    let body = json!({"product": "poggle", "title": "Fold constants"});
    let mut own = json_post("/api/issues", &body);
    let cookie = browser.cookie_header("/api/issues");
    for (name, value) in [
        (COOKIE.as_str(), cookie.as_str()),
        (HOST.as_str(), PAGE),
        (ORIGIN.as_str(), "http://127.0.0.1:5173"),
        ("sec-fetch-site", "same-origin"),
    ] {
        own.headers_mut()
            .insert(name.parse::<HeaderName>().unwrap(), value.parse().unwrap());
    }
    let (status, _) = send::<Value>(site.app.clone(), own).await;
    assert_eq!(status, StatusCode::CREATED);
}

#[sqlx::test]
async fn an_old_cookie_opens_nothing_after_a_person_signs_out(pool: PgPool) {
    let site = Site::new(pool).await;
    let (browser, other) = (site.signed_in().await, site.signed_in().await);
    let request = browser.request(&Method::DELETE, "/api/session");
    let Ok(response) = site.app.clone().oneshot(request).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert_eq!(browser.who().await, None);
    assert_eq!(other.who().await.as_deref(), Some("ada"));
    let mut after = browser.clone();
    after.keep(response.headers());
    assert!(after.cookies.is_empty());
}

#[sqlx::test]
async fn only_someone_who_is_signed_in_hears_what_changes(pool: PgPool) {
    let site = Site::new(pool).await;
    let (status, error): (_, ErrorBody) = site.browser().send(&Method::GET, "/api/signals").await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(error.code, ErrorCode::NotSignedIn);
}

#[sqlx::test]
async fn a_session_ends_after_two_weeks_without_use(pool: PgPool) {
    let site = Site::new(pool).await;
    let browser = site.signed_in().await;
    for _ in 0..3 {
        site.age(10).await;
        assert_eq!(browser.who().await.as_deref(), Some("ada"));
    }
    site.age(14).await;
    assert_eq!(browser.who().await, None);
    assert_eq!(site.counts().await, (1, 1));
    site.signed_in().await;
    assert_eq!(site.counts().await, (1, 1));
}

#[sqlx::test]
async fn the_database_holds_nothing_that_signs_in(pool: PgPool) {
    let site = Site::new(pool).await;
    let browser = site.signed_in().await;
    let (_, token) = &browser.cookies[SESSION];
    assert_eq!(Base64UrlUnpadded::decode_vec(token).unwrap().len(), 32);
    let rows = site.rows().await;
    let hex = |bytes: &[u8]| {
        bytes.iter().fold(String::new(), |mut text, byte| {
            write!(text, "{byte:02x}").unwrap();
            text
        })
    };
    assert!(rows.contains(&hex(&Sha256::digest(token))));
    for secret in [
        token.as_str(),
        &hex(token.as_bytes()),
        USER_TOKEN,
        &hex(USER_TOKEN.as_bytes()),
        CLIENT_SECRET,
    ] {
        assert!(!rows.contains(secret), "{secret}");
    }
}

#[sqlx::test]
async fn a_silent_github_stops_only_a_new_sign_in(pool: PgPool) {
    let site = Site::new(pool).await;
    let browser = site.signed_in().await;
    let mut new = site.browser();
    let page = new.start("/issues").await;
    let back = site.host.allow(&page, ADA);
    site.host.set(Trouble::Silent);
    let end = timeout(Duration::from_secs(9), new.follow(&back)).await;
    assert_eq!(end.unwrap(), problem("github_failed", "/issues"));
    assert_eq!(new.who().await, None);
    assert_eq!(browser.who().await.as_deref(), Some("ada"));
}

#[sqlx::test]
async fn a_wrong_secret_signs_nobody_in(pool: PgPool) {
    let site = Site::with_secret(pool, "another").await;
    let mut browser = site.browser();
    let page = browser.start("/").await;
    let end = browser.follow(&site.host.allow(&page, ADA)).await;
    assert_eq!(end, problem("github_failed", "/"));
    assert_eq!(site.counts().await, (1, 0));
}

#[sqlx::test]
async fn a_session_of_a_person_gives_them_only_their_rights(pool: PgPool) {
    let site = Site::new(pool).await;
    let browser = site.signed_in().await;
    let issue = json!({"product": "poggle", "title": "Fold constants"});
    let app = people_app(site.pool.clone(), ada(&site.pool).await);
    send::<Value>(app, json_post("/api/issues", &issue)).await;
    let items = async || {
        let (_, page): (_, Value) = browser.send(&Method::GET, "/api/issues").await;
        page["items"].as_array().unwrap().len()
    };
    assert_eq!(items().await, 1);
    let ada = key(ada(&site.pool).await);
    sqlx::query("update person set is_admin = false where id = $1")
        .bind(ada)
        .execute(&site.pool)
        .await
        .unwrap();
    assert_eq!(items().await, 0);
}

#[sqlx::test]
async fn without_sign_in_everyone_is_the_same_person(pool: PgPool) {
    let app = people_app(pool.clone(), ada(&pool).await);
    let mut browser = Browser {
        app,
        cookies: BTreeMap::new(),
    };
    let (_, session): (_, Value) = browser.send(&Method::GET, "/api/session").await;
    assert_eq!(session, json!({"login": "ada", "way": "nothing"}));
    assert_eq!(browser.start("/issues").await, "/issues");
    let back = browser.go("/api/session/github/callback?code=a", PAGE);
    assert_eq!(back.await, "/");
    assert!(browser.cookies.is_empty());
}
