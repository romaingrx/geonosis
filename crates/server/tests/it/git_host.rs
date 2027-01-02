//! A stand-in for GitHub: the few calls that core makes, on repos of the real git.

#![expect(
    clippy::indexing_slicing,
    clippy::map_err_ignore,
    clippy::unwrap_in_result,
    reason = "a call that this does not know fails the test"
)]

use std::{
    collections::BTreeMap,
    fs,
    future::pending,
    io::Write as _,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    str,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use axum::{
    Form, Json, Router,
    body::{Body, Bytes, to_bytes},
    extract::{DefaultBodyLimit, Path as UrlPath, Request, State},
    http::{
        HeaderMap, Method, StatusCode,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{any, get, post},
};
use base64ct::{Base64, Base64UrlUnpadded, Encoding as _};
use kernel::{
    commits::CommitHash,
    repos::{Commits, Repo},
};
use octocrab::jsonwebtoken::{Algorithm, DecodingKey, Validation, decode};
use reqwest::Url;
use serde_json::{Value, json};
use sha2::{Digest as _, Sha256};
use tokio::{net::TcpListener, task::JoinHandle, time::sleep};
use uuid::Uuid;

pub(crate) const TOKEN: &str = "token-of-the-installation";

pub(crate) const CLIENT_ID: &str = "Iv1.geonosis";
pub(crate) const CLIENT_SECRET: &str = "secret-of-the-client";
/// The start of each token with which the app can ask about a person.
pub(crate) const USER_TOKEN: &str = "token-of-user-";

/// GitHub for one test. It stops with the test.
pub(crate) struct GitHost {
    pub(crate) address: String,
    shared: Shared,
    server: JoinHandle<()>,
}

type Shared = Arc<Mutex<Site>>;

struct Site {
    root: PathBuf,
    address: String,
    key: DecodingKey,
    new_key: Option<String>,
    calls: usize,
    trouble: Trouble,
    pulls: Vec<Value>,
    moves: usize,
    merge_branches: Vec<String>,
    git_calls: Vec<Vec<u8>>,
    /// What main of each repo requires: its rules, and the older protection of the branch.
    required: BTreeMap<String, [Value; 2]>,
    /// By their code. GitHub takes each one once.
    grants: BTreeMap<String, Grant>,
}

/// What a person allowed on the page of GitHub.
struct Grant {
    user: u64,
    callback: String,
    challenge: String,
}

#[derive(Clone)]
pub(crate) enum Trouble {
    None,
    /// The call with this number fails before GitHub does it.
    Before(usize),
    /// GitHub does the call with this number, but its answer gets lost.
    After(usize),
    /// Main moves to this commit right before it should land.
    Overtaken(CommitHash),
    /// Every move of main fails like this.
    Move(Value),
    /// A rule of main refuses it, for example because a check still runs.
    Blocked,
    /// The same, and these are the check suites of each commit, with their newest check runs.
    Checks(Value),
    /// What GitHub says about the app itself.
    App(Value),
    /// The rights that somebody accepted for it.
    Accepted(Value),
    /// The app may not read what main requires.
    HiddenRules,
    /// The app lost its access to every repo.
    Hidden,
    RateLimit,
    Silent,
    /// Every answer takes this long.
    Slow(Duration),
    Git(StatusCode),
    /// GitHub takes the start of a push, and then nothing more.
    Stuck,
}

type Answer = Result<Json<Value>, (StatusCode, Json<Value>)>;

/// For the calls that can end without a body.
type MaybeEmpty = Result<Response, (StatusCode, Json<Value>)>;

fn refuse(status: StatusCode, message: &str) -> (StatusCode, Json<Value>) {
    (status, Json(json!({"message": message})))
}

fn invalid(message: &str) -> (StatusCode, Json<Value>) {
    refuse(StatusCode::UNPROCESSABLE_ENTITY, message)
}

fn missing() -> (StatusCode, Json<Value>) {
    refuse(StatusCode::NOT_FOUND, "Not Found")
}

fn lock(shared: &Shared) -> MutexGuard<'_, Site> {
    shared.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Drop for GitHost {
    fn drop(&mut self) {
        self.server.abort();
        drop(fs::remove_dir_all(&lock(&self.shared).root));
    }
}

impl GitHost {
    /// `key` is the private key of the app.
    pub(crate) async fn new(repos: &[&Repo], key: &str) -> Self {
        let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("git-{}", Uuid::new_v4()));
        for repo in repos {
            let folder = root.join(repo.as_str());
            fs::create_dir_all(&folder).unwrap();
            git(&folder, &["init", "--quiet", "--bare"], b"").unwrap();
        }
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let public = openssl(&["rsa", "-pubout"], key.as_bytes()).unwrap();
        let shared = Arc::new(Mutex::new(Site {
            root,
            address: address.clone(),
            key: DecodingKey::from_rsa_pem(&public).unwrap(),
            new_key: Some(key.to_owned()),
            calls: 0,
            trouble: Trouble::None,
            pulls: Vec::new(),
            moves: 0,
            merge_branches: Vec::new(),
            git_calls: Vec::new(),
            required: BTreeMap::new(),
            grants: BTreeMap::new(),
        }));
        let app = Router::new()
            .route("/repos/{owner}/{name}/installation", get(installation))
            .route("/app/installations/7/access_tokens", post(access_token))
            .route("/app-manifests/{code}/conversions", post(conversion))
            .route("/app", get(the_app))
            .route("/login/oauth/access_token", post(user_token))
            .route("/user", get(own_user))
            .route("/users/{login}", get(user_with_login))
            .route("/user/{id}", get(user_with_id))
            .route("/repos/{owner}/{name}", get(repository))
            .route("/repos/{owner}/{name}/{*call}", any(repo_call))
            .route("/graphql", post(graph))
            .layer(middleware::from_fn_with_state(Arc::clone(&shared), disturb))
            .route("/{owner}/{name}/{service}", post(git_call))
            .layer(DefaultBodyLimit::disable())
            .with_state(Arc::clone(&shared));
        let server = tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        Self {
            address,
            shared,
            server,
        }
    }

    /// The person with this id says yes on the page to which core sent them. Returns where
    /// GitHub sends their browser.
    pub(crate) fn allow(&self, page: &str, user: u64) -> Url {
        let page = Url::parse(page).unwrap();
        assert!(
            page.as_str()
                .starts_with(&format!("{}/login/oauth/authorize?", self.address))
        );
        let asked: BTreeMap<_, _> = page.query_pairs().into_owned().collect();
        assert_eq!(asked["client_id"], CLIENT_ID);
        assert_eq!(asked["response_type"], "code");
        assert_eq!(asked["code_challenge_method"], "S256");
        let mut callback = Url::parse(&asked["redirect_uri"]).unwrap();
        let code = Uuid::new_v4().to_string();
        let grant = Grant {
            user,
            callback: callback.to_string(),
            challenge: asked["code_challenge"].clone(),
        };
        lock(&self.shared).grants.insert(code.clone(), grant);
        callback
            .query_pairs_mut()
            .append_pair("code", &code)
            .append_pair("state", &asked["state"]);
        callback
    }

    /// Begins to count again.
    pub(crate) fn set(&self, trouble: Trouble) {
        let mut site = lock(&self.shared);
        site.calls = 0;
        site.moves = 0;
        site.merge_branches.clear();
        site.pulls.clear();
        site.git_calls.clear();
        site.trouble = trouble;
    }

    /// The rules of main, and the older protection of the branch.
    pub(crate) fn require(&self, repo: &Repo, required: [Value; 2]) {
        let name = repo.as_str().to_owned();
        lock(&self.shared).required.insert(name, required);
    }

    /// The checks finished, and nothing blocks main any more.
    pub(crate) fn allow_moves(&self) {
        lock(&self.shared).trouble = Trouble::None;
    }

    /// How many calls came since the last [`Self::set`].
    pub(crate) fn calls(&self) -> usize {
        lock(&self.shared).calls
    }

    /// How often main moved through the API since then.
    pub(crate) fn moves(&self) -> usize {
        lock(&self.shared).moves
    }

    /// Where each merge through the API went since then.
    pub(crate) fn merge_branches(&self) -> Vec<String> {
        lock(&self.shared).merge_branches.clone()
    }

    /// The title and the commit of each pull request since then.
    pub(crate) fn pulls(&self) -> Vec<(String, String)> {
        let text = |value: &Value| value.as_str().unwrap().to_owned();
        let site = lock(&self.shared);
        site.pulls
            .iter()
            .map(|pull| (text(&pull["title"]), text(&pull["sha"])))
            .collect()
    }

    pub(crate) fn git_calls(&self) -> Vec<Vec<u8>> {
        lock(&self.shared).git_calls.clone()
    }

    pub(crate) fn git(&self, repo: &Repo, arguments: &[&str]) -> String {
        let folder = lock(&self.shared).root.join(repo.as_str());
        let output = git(&folder, arguments, b"").unwrap();
        String::from_utf8(output).unwrap().trim_end().to_owned()
    }

    /// Commits exactly these files.
    pub(crate) fn commit(
        &self,
        repo: &Repo,
        parents: &[&CommitHash],
        message: &str,
        files: &[(&str, &[u8])],
    ) -> CommitHash {
        let folder = lock(&self.shared).root.join(repo.as_str());
        let tree = tree_of(&folder, files);
        let parents: Vec<_> = parents.iter().map(|parent| parent.as_str()).collect();
        parse(&commit_tree(&folder, &tree, &parents, message).unwrap())
    }

    /// The same commit, but this file can be run.
    pub(crate) fn executable(&self, repo: &Repo, commit: &CommitHash, path: &str) -> CommitHash {
        let folder = lock(&self.shared).root.join(repo.as_str());
        let commit = commit.as_str();
        let blob = self.git(repo, &["rev-parse", &format!("{commit}:{path}")]);
        let index = folder.join(format!("index-{}", Uuid::new_v4()));
        let run = |arguments: &[&str]| line(git_with(&folder, &index, arguments, b"").unwrap());
        run(&["read-tree", commit]);
        run(&[
            "update-index",
            "--cacheinfo",
            &format!("100755,{blob},{path}"),
        ]);
        let tree = run(&["write-tree"]);
        drop(fs::remove_file(&index));
        let parent = self.git(repo, &["rev-parse", &format!("{commit}^")]);
        parse(&commit_tree(&folder, &tree, &[&parent], "Program").unwrap())
    }

    pub(crate) fn set_main(&self, repo: &Repo, commit: &CommitHash) {
        self.git(repo, &["update-ref", "refs/heads/main", commit.as_str()]);
    }

    pub(crate) fn main(&self, repo: &Repo) -> CommitHash {
        parse(&self.git(repo, &["rev-parse", "refs/heads/main"]))
    }

    /// The author and the committer.
    pub(crate) fn signatures(&self, repo: &Repo, commit: &CommitHash) -> String {
        let format = "--format=%an <%ae>, %cn <%ce>";
        self.git(repo, &["show", "--no-patch", format, commit.as_str()])
    }

    /// Every file of a commit with its content.
    pub(crate) fn files(&self, repo: &Repo, commit: &CommitHash) -> BTreeMap<String, Vec<u8>> {
        let folder = lock(&self.shared).root.join(repo.as_str());
        let list = self.git(repo, &["ls-tree", "-r", "--name-only", commit.as_str()]);
        list.lines()
            .map(|path| {
                let object = format!("{}:{path}", commit.as_str());
                let content = git(&folder, &["cat-file", "blob", &object], b"").unwrap();
                (path.to_owned(), content)
            })
            .collect()
    }

    pub(crate) fn mains(&self, repos: &[&Repo]) -> Commits {
        repos
            .iter()
            .map(|repo| ((*repo).clone(), self.main(repo)))
            .collect()
    }
}

fn parse(text: &str) -> CommitHash {
    CommitHash::parse(text).unwrap()
}

fn line(output: Vec<u8>) -> String {
    String::from_utf8(output).unwrap().trim_end().to_owned()
}

/// Runs git in this repo, and returns what it printed or said about its failure.
fn git(folder: &Path, arguments: &[&str], input: &[u8]) -> Result<Vec<u8>, String> {
    git_with(folder, &folder.join("index"), arguments, input)
}

fn git_with(
    folder: &Path,
    index: &Path,
    arguments: &[&str],
    input: &[u8],
) -> Result<Vec<u8>, String> {
    git_by([ADA, ADA], folder, index, arguments, input)
}

fn git_by(
    who: [(&str, &str); 2],
    folder: &Path,
    index: &Path,
    arguments: &[&str],
    input: &[u8],
) -> Result<Vec<u8>, String> {
    let mut command = Command::new("git");
    // Inside of a hook, these name the repo of these tests.
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_PREFIX"] {
        command.env_remove(name);
    }
    for (role, (name, email)) in ["AUTHOR", "COMMITTER"].into_iter().zip(who) {
        command.env(format!("GIT_{role}_NAME"), name);
        command.env(format!("GIT_{role}_EMAIL"), email);
    }
    command
        .current_dir(folder)
        .env("GIT_INDEX_FILE", index)
        .args(["-c", "commit.gpgsign=false"])
        .args(arguments);
    output_of(command, input)
}

pub(crate) fn openssl(arguments: &[&str], input: &[u8]) -> Result<Vec<u8>, String> {
    let mut command = Command::new("openssl");
    command.args(arguments);
    output_of(command, input)
}

fn output_of(mut command: Command, input: &[u8]) -> Result<Vec<u8>, String> {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    // A program that does not read its input can be gone already.
    drop(child.stdin.take().unwrap().write_all(input));
    let output = child.wait_with_output().unwrap();
    if output.status.success() {
        Ok(output.stdout)
    } else {
        Err(String::from_utf8_lossy(&output.stderr).into_owned())
    }
}

const ADA: (&str, &str) = ("Ada", "ada@example.com");

fn commit_tree(
    folder: &Path,
    tree: &str,
    parents: &[&str],
    message: &str,
) -> Result<String, String> {
    commit_tree_by(folder, [ADA, ADA], tree, parents, message)
}

fn commit_tree_by(
    folder: &Path,
    who: [(&str, &str); 2],
    tree: &str,
    parents: &[&str],
    message: &str,
) -> Result<String, String> {
    let mut arguments = vec!["commit-tree", tree];
    for parent in parents {
        arguments.extend(["-p", parent]);
    }
    git_by(
        who,
        folder,
        &folder.join("index"),
        &arguments,
        message.as_bytes(),
    )
    .map(line)
}

fn tree_of(folder: &Path, files: &[(&str, &[u8])]) -> String {
    let index = folder.join(format!("index-{}", Uuid::new_v4()));
    for (path, content) in files {
        let blob = line(git(folder, &["hash-object", "-w", "--stdin"], content).unwrap());
        let entry = format!("100644,{blob},{path}");
        let add = ["update-index", "--add", "--cacheinfo", &entry];
        git_with(folder, &index, &add, b"").unwrap();
    }
    let tree = line(git_with(folder, &index, &["write-tree"], b"").unwrap());
    drop(fs::remove_file(index));
    tree
}

/// Counts each call, and makes the one fail that the test chose.
async fn disturb(State(shared): State<Shared>, request: Request, next: Next) -> Response {
    let (call, trouble) = {
        let mut site = lock(&shared);
        site.calls = site.calls.saturating_add(1);
        (site.calls, site.trouble.clone())
    };
    let failed = || refuse(StatusCode::BAD_GATEWAY, "Server Error").into_response();
    match trouble {
        Trouble::Before(number) if number == call => failed(),
        Trouble::After(number) if number == call => {
            next.run(request).await;
            failed()
        }
        Trouble::Hidden => missing().into_response(),
        Trouble::RateLimit => {
            let message = "API rate limit exceeded for installation ID 7.";
            refuse(StatusCode::FORBIDDEN, message).into_response()
        }
        Trouble::Silent => pending().await,
        Trouble::Slow(time) => {
            sleep(time).await;
            next.run(request).await
        }
        Trouble::None
        | Trouble::Before(_)
        | Trouble::After(_)
        | Trouble::Overtaken(_)
        | Trouble::Blocked
        | Trouble::Checks(_)
        | Trouble::App(_)
        | Trouble::Accepted(_)
        | Trouble::HiddenRules
        | Trouble::Git(_)
        | Trouble::Stuck
        | Trouble::Move(_) => next.run(request).await,
    }
}

fn authorization(headers: &HeaderMap) -> &str {
    headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
}

/// Only the app itself may ask this, with a token that it signed for its id.
fn check_app(shared: &Shared, headers: &HeaderMap) -> Result<(), (StatusCode, Json<Value>)> {
    let token = authorization(headers).trim_start_matches("Bearer ");
    let rules = Validation::new(Algorithm::RS256);
    decode::<Value>(token, &lock(shared).key, &rules)
        .ok()
        // `Validation` lets every issuer that is a number through.
        .filter(|token| token.claims["iss"] == json!(42))
        .map(drop)
        .ok_or_else(|| refuse(StatusCode::UNAUTHORIZED, "The token could not be decoded"))
}

fn check_token(headers: &HeaderMap) -> Result<(), (StatusCode, Json<Value>)> {
    authorization(headers)
        .ends_with(TOKEN)
        .then_some(())
        .ok_or_else(|| refuse(StatusCode::UNAUTHORIZED, "Bad credentials"))
}

async fn installation(
    State(shared): State<Shared>,
    UrlPath((owner, name)): UrlPath<(String, String)>,
    headers: HeaderMap,
) -> Answer {
    check_app(&shared, &headers)?;
    folder(&shared, &owner, &name)?;
    let permissions = if let Trouble::Accepted(rights) = &lock(&shared).trouble {
        rights.clone()
    } else {
        rights()
    };
    let page = "https://github.com/settings/installations/7";
    Ok(Json(
        json!({"id": 7, "html_url": page, "permissions": permissions}),
    ))
}

fn rights() -> Value {
    json!({"checks": "read", "contents": "write", "pull_requests": "write"})
}

/// Of a new app. GitHub takes it once.
pub(crate) const CODE: &str = "code-of-the-app";

/// How long GitHub takes for it.
pub(crate) const CONVERSION: Duration = Duration::from_millis(300);

async fn conversion(State(shared): State<Shared>, UrlPath(code): UrlPath<String>) -> Answer {
    let pem = lock(&shared).new_key.take_if(|_| code == CODE);
    let pem = pem.ok_or_else(missing)?;
    sleep(CONVERSION).await;
    Ok(Json(json!({
        "id": 4242,
        // The person changed the name on GitHub.
        "slug": "another-name",
        "pem": pem,
        "client_secret": CLIENT_SECRET,
        "webhook_secret": null,
    })))
}

async fn access_token(State(shared): State<Shared>, headers: HeaderMap) -> Answer {
    check_app(&shared, &headers)?;
    Ok(Json(json!({
        "token": TOKEN,
        "expires_at": "2999-01-01T00:00:00Z",
        "permissions": {},
    })))
}

async fn the_app(State(shared): State<Shared>, headers: HeaderMap) -> Answer {
    check_app(&shared, &headers)?;
    let app = if let Trouble::App(app) = &lock(&shared).trouble {
        app.clone()
    } else {
        let owner = json!({"login": "ada", "type": "User"});
        json!({"slug": "geonosis", "client_id": CLIENT_ID, "owner": owner, "permissions": rights()})
    };
    Ok(Json(app))
}

/// GitHub answers 200 also when it refuses.
async fn user_token(
    State(shared): State<Shared>,
    Form(sent): Form<BTreeMap<String, String>>,
) -> Json<Value> {
    let refuse = |error: &str| Json(json!({"error": error, "error_description": "No."}));
    if sent["client_id"] != CLIENT_ID || sent["client_secret"] != CLIENT_SECRET {
        return refuse("incorrect_client_credentials");
    }
    let Some(grant) = lock(&shared).grants.remove(&sent["code"]) else {
        return refuse("bad_verification_code");
    };
    let challenge = Base64UrlUnpadded::encode_string(&Sha256::digest(&sent["code_verifier"]));
    if challenge != grant.challenge || sent["redirect_uri"] != grant.callback {
        return refuse("bad_verification_code");
    }
    let token = format!("{USER_TOKEN}{}", grant.user);
    Json(json!({"access_token": token, "token_type": "bearer", "scope": ""}))
}

async fn own_user(headers: HeaderMap) -> Answer {
    let (_, id) = authorization(&headers)
        .split_once(USER_TOKEN)
        .ok_or_else(|| refuse(StatusCode::UNAUTHORIZED, "Bad credentials"))?;
    Ok(Json(
        json!({"id": id.parse::<u64>().unwrap(), "login": "anything", "name": null}),
    ))
}

fn users() -> [Value; 2] {
    [
        json!({"id": 7, "login": "ada", "name": "Ada Lovelace"}),
        json!({"id": 8, "login": "geonosis[bot]", "name": null}),
    ]
}

async fn user_with_login(headers: HeaderMap, UrlPath(login): UrlPath<String>) -> Answer {
    check_token(&headers)?;
    let found = users().into_iter().find(|user| user["login"] == *login);
    found.map(Json).ok_or_else(missing)
}

async fn user_with_id(headers: HeaderMap, UrlPath(id): UrlPath<u64>) -> Answer {
    check_token(&headers)?;
    let found = users().into_iter().find(|user| user["id"] == id);
    found.map(Json).ok_or_else(missing)
}

fn folder(shared: &Shared, owner: &str, name: &str) -> Result<PathBuf, (StatusCode, Json<Value>)> {
    let folder = lock(shared).root.join(owner).join(name);
    folder.exists().then_some(folder).ok_or_else(missing)
}

async fn repository(
    State(shared): State<Shared>,
    UrlPath((owner, name)): UrlPath<(String, String)>,
    headers: HeaderMap,
) -> Answer {
    check_token(&headers)?;
    folder(&shared, &owner, &name)?;
    let address = lock(&shared).address.clone();
    Ok(Json(json!({
        "node_id": format!("{owner}/{name}"),
        "clone_url": format!("{address}/{owner}/{name}.git"),
    })))
}

/// GitHub shows the token only as the password of this user.
fn check_password(headers: &HeaderMap) -> Result<(), (StatusCode, Json<Value>)> {
    let expected = Base64::encode_string(format!("x-access-token:{TOKEN}").as_bytes());
    (authorization(headers) == format!("Basic {expected}"))
        .then_some(())
        .ok_or_else(|| refuse(StatusCode::UNAUTHORIZED, "Bad credentials"))
}

async fn git_call(
    State(shared): State<Shared>,
    UrlPath((owner, name, service)): UrlPath<(String, String, String)>,
    headers: HeaderMap,
    body: Body,
) -> MaybeEmpty {
    check_password(&headers)?;
    let folder = folder(&shared, &owner, name.strip_suffix(".git").unwrap())?;
    let trouble = lock(&shared).trouble.clone();
    if matches!(trouble, Trouble::Stuck) {
        pending::<()>().await;
    }
    let body = to_bytes(body, usize::MAX).await.unwrap();
    if let Trouble::Git(status) = trouble {
        return Err(refuse(status, "No"));
    }
    lock(&shared).git_calls.push(body.to_vec());
    Ok(http_backend(&folder, &service, &headers, &body))
}

fn http_backend(folder: &Path, service: &str, headers: &HeaderMap, body: &[u8]) -> Response {
    let header = |name: &str| {
        headers
            .get(name)
            .map_or("", |value| value.to_str().unwrap())
    };
    let mut command = Command::new("git");
    command
        .arg("http-backend")
        .env("GIT_PROJECT_ROOT", folder)
        .env("GIT_HTTP_EXPORT_ALL", "1")
        .env("REMOTE_USER", "geonosis")
        .env("REQUEST_METHOD", "POST")
        .env("PATH_INFO", format!("/{service}"))
        .env("CONTENT_TYPE", header("content-type"))
        .env("GIT_PROTOCOL", header("git-protocol"));
    let output = output_of(command, body).unwrap();
    let end = output.windows(4).position(|four| four == b"\r\n\r\n");
    let (head, rest) = output.split_at(end.unwrap());
    let kind = str::from_utf8(head)
        .unwrap()
        .lines()
        .find_map(|line| line.strip_prefix("Content-Type: "))
        .unwrap()
        .to_owned();
    ([(CONTENT_TYPE, kind)], rest[4..].to_vec()).into_response()
}

async fn repo_call(
    State(shared): State<Shared>,
    UrlPath((owner, name, call)): UrlPath<(String, String, String)>,
    method: Method,
    headers: HeaderMap,
    body: Bytes,
) -> MaybeEmpty {
    check_token(&headers)?;
    let folder = folder(&shared, &owner, &name)?;
    let body: Value = serde_json::from_slice(&body).unwrap_or_default();
    let call = call.strip_prefix("git/").unwrap_or(&call);
    let (start, rest) = call.split_once('/').unwrap_or((call, ""));
    let answer = match (method.as_str(), start, rest) {
        ("GET", "ref", at) => one_ref(&folder, &format!("refs/{at}")).ok_or_else(missing),
        ("GET", "matching-refs", start) => Ok(matching_refs(&folder, start)),
        ("POST", "refs", _) => create_ref(&folder, &body),
        ("PATCH", "refs", at) => move_ref(&folder, at, &body),
        ("DELETE", "refs", at) => {
            git(&folder, &["update-ref", "-d", &format!("refs/{at}")], b"").unwrap();
            return Ok(StatusCode::NO_CONTENT.into_response());
        }
        ("GET", "commits", hash) => commit_answer(&folder, hash),
        ("POST", "commits", _) => create_commit(&folder, &body),
        ("POST", "merges", _) => {
            let branch = string(&body, "base").to_owned();
            lock(&shared).merge_branches.push(branch);
            return merge(&folder, &body);
        }
        ("GET", "compare", range) => compare(&folder, range),
        ("GET", "rules", _) if matches!(lock(&shared).trouble, Trouble::HiddenRules) => {
            Err(refuse(
                StatusCode::FORBIDDEN,
                "Resource not accessible by integration",
            ))
        }
        ("GET", "rules", "branches/main") => Ok(Json(required(&shared, &owner, &name)[0].clone())),
        ("GET", "branches", "main") => {
            let [_, protection] = required(&shared, &owner, &name);
            Ok(Json(json!({"name": "main", "protection": protection})))
        }
        ("POST", "pulls", _) => open_pull(&shared, &folder, &body),
        _ => Err(missing()),
    };
    answer.map(IntoResponse::into_response)
}

/// A repo without rules is the usual one.
fn required(shared: &Shared, owner: &str, name: &str) -> [Value; 2] {
    let found = lock(shared)
        .required
        .get(&format!("{owner}/{name}"))
        .cloned();
    found.unwrap_or_else(|| {
        let off = json!({"enforcement_level": "off", "contexts": [], "checks": []});
        [
            json!([]),
            json!({"enabled": false, "required_status_checks": off}),
        ]
    })
}

fn string<'a>(body: &'a Value, field: &str) -> &'a str {
    body[field].as_str().unwrap()
}

fn one_ref(folder: &Path, name: &str) -> Option<Json<Value>> {
    let hash = git(folder, &["rev-parse", "--verify", "--quiet", name], b"").ok()?;
    Some(Json(json!({"ref": name, "object": {"sha": line(hash)}})))
}

fn matching_refs(folder: &Path, start: &str) -> Json<Value> {
    let format = "--format=%(refname) %(objectname)";
    let all = line(git(folder, &["for-each-ref", format], b"").unwrap());
    let start = format!("refs/{start}");
    let found = all.lines().filter(|found| found.starts_with(&start));
    Json(
        found
            .map(|found| {
                let (name, hash) = found.split_once(' ').unwrap();
                json!({"ref": name, "object": {"sha": hash}})
            })
            .collect(),
    )
}

fn create_ref(folder: &Path, body: &Value) -> Answer {
    let (name, hash) = (string(body, "ref"), string(body, "sha"));
    let none = "0".repeat(40);
    git(folder, &["update-ref", name, hash, &none], b"")
        .map_err(|_| invalid("Reference already exists"))?;
    one_ref(folder, name).ok_or_else(missing)
}

fn move_ref(folder: &Path, name: &str, body: &Value) -> Answer {
    let name = format!("refs/{name}");
    if name == "refs/heads/main" || body["force"] != json!(true) {
        return Err(invalid("main moves only in one way"));
    }
    git(folder, &["rev-parse", "--verify", &name], b"")
        .map_err(|_| invalid("Reference does not exist"))?;
    git(folder, &["update-ref", &name, string(body, "sha")], b"").unwrap();
    one_ref(folder, &name).ok_or_else(missing)
}

fn commit_answer(folder: &Path, hash: &str) -> Answer {
    let show = ["show", "--no-patch", "--format=%T%n%P%n%an%n%ae%n%B", hash];
    let shown = line(git(folder, &show, b"").map_err(|_| missing())?);
    let mut lines = shown.splitn(5, '\n');
    let tree = lines.next().unwrap();
    let parents: Vec<_> = lines
        .next()
        .unwrap()
        .split_whitespace()
        .map(|parent| json!({"sha": parent}))
        .collect();
    let author = json!({"name": lines.next().unwrap(), "email": lines.next().unwrap()});
    let message = lines.next().unwrap_or_default();
    Ok(Json(json!({
        "sha": hash,
        "tree": {"sha": tree},
        "parents": parents,
        "author": author,
        "message": message,
    })))
}

fn create_commit(folder: &Path, body: &Value) -> Answer {
    let parents: Vec<_> = body["parents"].as_array().unwrap().iter().collect();
    let parents: Vec<_> = parents
        .iter()
        .map(|parent| parent.as_str().unwrap())
        .collect();
    let who = ["author", "committer"].map(|role| {
        let signature = &body[role];
        (string(signature, "name"), string(signature, "email"))
    });
    let made = commit_tree_by(
        folder,
        who,
        string(body, "tree"),
        &parents,
        string(body, "message"),
    );
    commit_answer(folder, &made.map_err(|error| invalid(&error))?)
}

fn merge(folder: &Path, body: &Value) -> MaybeEmpty {
    let branch = format!("refs/heads/{}", string(body, "base"));
    let base = line(git(folder, &["rev-parse", &branch], b"").map_err(|_| missing())?);
    let head = string(body, "head");
    if git(folder, &["merge-base", "--is-ancestor", head, &base], b"").is_ok() {
        return Ok(StatusCode::NO_CONTENT.into_response());
    }
    let tree = git(folder, &["merge-tree", "--write-tree", &base, head], b"")
        .map_err(|_| refuse(StatusCode::CONFLICT, "Merge conflict"))?;
    let tree = line(tree);
    let merged = commit_tree(folder, &tree, &[&base, head], "Merge").unwrap();
    git(folder, &["update-ref", &branch, &merged], b"").unwrap();
    let answer = json!({"sha": merged, "commit": {"tree": {"sha": tree}}});
    Ok(Json(answer).into_response())
}

fn compare(folder: &Path, range: &str) -> Answer {
    let (base, head) = range.split_once("...").unwrap();
    let branch = format!("refs/heads/{head}");
    let head = one_ref(folder, &branch).map_or(head, |_| &branch);
    let count = |between: String| git(folder, &["rev-list", "--count", &between], b"").map(line);
    let ahead = count(format!("{base}..{head}")).map_err(|_| missing())?;
    let behind = count(format!("{head}..{base}")).map_err(|_| missing())?;
    let status = match (ahead.as_str(), behind.as_str()) {
        ("0", "0") => "identical",
        (_, "0") => "ahead",
        ("0", _) => "behind",
        _ => "diverged",
    };
    let files = files_between(folder, base, head);
    Ok(Json(json!({"status": status, "files": files})))
}

/// GitHub compares no more files.
const FILES: usize = 300;
/// A stand-in for the sizes from which GitHub cuts a patch, or gives none.
const LINES: usize = 1000;
const NO_LINES: usize = 2000;

fn files_between(folder: &Path, base: &str, head: &str) -> Vec<Value> {
    let diff = |kind: &str| {
        let arguments = ["diff", "--find-renames", kind, base, head];
        line(git(folder, &arguments, b"").unwrap())
    };
    let (changes, counts, patches) = (diff("--name-status"), diff("--numstat"), diff("--patch"));
    let patches = format!("\n{patches}");
    let patches = patches.split("\ndiff --git ").skip(1);
    let files = changes.lines().zip(counts.lines()).zip(patches);
    let files = files.take(FILES).map(|((change, lines), patch)| {
        let words: Vec<_> = change.split('\t').collect();
        // git writes `-` for a binary file.
        let mut numbers = lines.split('\t').map(|count| count.parse().unwrap_or(0));
        let (added, removed): (usize, usize) = (numbers.next().unwrap(), numbers.next().unwrap());
        let mut file = json!({
            "filename": words.last(),
            "status": match words[0].chars().next() {
                Some('A') => "added",
                Some('D') => "removed",
                Some('R') => "renamed",
                _ => "modified",
            },
            "additions": added,
            "deletions": removed,
        });
        if words.len() > 2 {
            file["previous_filename"] = json!(words[1]);
        }
        let hunks = patch.lines().skip_while(|line| !line.starts_with("@@ "));
        let hunks: Vec<_> = hunks.take(LINES).collect();
        if !hunks.is_empty() && added.max(removed) < NO_LINES {
            file["patch"] = json!(hunks.join("\n"));
        }
        file
    });
    files.collect()
}

fn open_pull(shared: &Shared, folder: &Path, body: &Value) -> Answer {
    let head = string(body, "head");
    let found = one_ref(folder, &format!("refs/heads/{head}"));
    let sha = found.ok_or_else(|| invalid("head is invalid"))?["object"]["sha"].clone();
    let mut site = lock(shared);
    if site.pulls.iter().any(|pull| pull["head"] == head) {
        return Err(invalid("A pull request already exists"));
    }
    let pull = json!({"title": string(body, "title"), "head": head, "sha": sha});
    site.pulls.push(pull.clone());
    Ok(Json(pull))
}

async fn graph(
    State(shared): State<Shared>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Answer {
    check_token(&headers)?;
    let query = string(&body, "query");
    if query.contains("checkSuites") {
        return Ok(check_suites(&shared, &body["variables"]));
    }
    if query.contains("blame(") {
        return Ok(blame(&shared, &body["variables"]));
    }
    if query.starts_with("query") {
        return Ok(pull_state(&shared, &body["variables"]["branch"]));
    }
    move_main(&shared, &body)
}

fn check_suites(shared: &Shared, variables: &Value) -> Json<Value> {
    let site = lock(shared);
    let asked = (&variables["pull"], &variables["commit"]);
    let mut pulls = site.pulls.iter();
    assert!(pulls.any(|pull| (&pull["head"], &pull["sha"]) == asked));
    let suites = if let Trouble::Checks(suites) = &site.trouble {
        suites.clone()
    } else {
        json!([])
    };
    let commit = json!({"checkSuites": {"nodes": suites}});
    Json(json!({"data": {"repository": {"commit": commit}}}))
}

fn blame(shared: &Shared, variables: &Value) -> Json<Value> {
    let folder = lock(shared).root.join(string(variables, "repository"));
    let (commit, path) = (string(variables, "commit"), string(variables, "path"));
    let found = git(&folder, &["blame", "--porcelain", commit, "--", path], b"");
    let Ok(found) = found.map(line) else {
        let error = json!({"type": "NOT_FOUND", "message": "Could not resolve the path"});
        return Json(json!({"data": {"repository": {"commit": null}}, "errors": [error]}));
    };
    let ranges = found.lines().filter_map(|header| {
        let words: Vec<_> = header.split(' ').collect();
        let [hash, _, first, count] = words[..] else {
            return None;
        };
        let (first, count): (u32, u32) = (first.parse().ok()?, count.parse().ok()?);
        let show = ["show", "--no-patch", "--format=%an%n%aI%n%s", hash];
        let shown = line(git(&folder, &show, b"").ok()?);
        let about: Vec<_> = shown.splitn(3, '\n').collect();
        Some(json!({
            "startingLine": first,
            "endingLine": first.saturating_add(count).saturating_sub(1),
            "commit": {
                "oid": hash,
                "messageHeadline": about[2],
                "author": {"name": about[0], "date": about[1]},
            },
        }))
    });
    let ranges: Vec<_> = ranges.collect();
    Json(json!({"data": {"repository": {"commit": {"blame": {"ranges": ranges}}}}}))
}

fn pull_state(shared: &Shared, branch: &Value) -> Json<Value> {
    let site = lock(shared);
    let state = if matches!(site.trouble, Trouble::Blocked | Trouble::Checks(_)) {
        "BLOCKED"
    } else {
        "CLEAN"
    };
    let of_branch = site.pulls.iter().filter(|pull| pull["head"] == *branch);
    let nodes: Vec<_> = of_branch
        .map(|pull| json!({"id": pull["head"], "mergeStateStatus": state}))
        .collect();
    Json(json!({"data": {"repository": {"pullRequests": {"nodes": nodes}}}}))
}

fn move_main(shared: &Shared, body: &Value) -> Answer {
    let input = &body["variables"]["input"];
    let update = &input["refUpdates"][0];
    let mut site = lock(shared);
    let folder = site.root.join(string(input, "repositoryId"));
    let (name, before, after) = (
        string(update, "name"),
        string(update, "beforeOid"),
        string(update, "afterOid"),
    );
    let refused = |kind: &str| {
        let error = json!({"type": kind, "message": "it is not at that commit"});
        Ok(Json(
            json!({"data": {"updateRefs": null}, "errors": [error]}),
        ))
    };
    match site.trouble.clone() {
        Trouble::Move(answer) => return Ok(Json(answer)),
        Trouble::Blocked | Trouble::Checks(_) => return refused("UNPROCESSABLE"),
        Trouble::Overtaken(commit) => {
            git(&folder, &["update-ref", name, commit.as_str()], b"").unwrap();
        }
        Trouble::None
        | Trouble::Before(_)
        | Trouble::After(_)
        | Trouble::App(_)
        | Trouble::Accepted(_)
        | Trouble::HiddenRules
        | Trouble::Hidden
        | Trouble::RateLimit
        | Trouble::Silent
        | Trouble::Slow(_)
        | Trouble::Git(_)
        | Trouble::Stuck => {}
    }
    let is_forward = ["merge-base", "--is-ancestor", before, after];
    if git(&folder, &is_forward, b"").is_err() || update["force"] != json!(false) {
        return refused("UNPROCESSABLE");
    }
    if git(&folder, &["update-ref", name, after, before], b"").is_err() {
        return refused("STALE_DATA");
    }
    site.moves = site.moves.saturating_add(1);
    Ok(Json(
        json!({"data": {"updateRefs": {"clientMutationId": null}}}),
    ))
}
