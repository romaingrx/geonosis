//! Starts the real program, because only it has settings, signals and an exit code.

use std::{fs, net::SocketAddr, path::Path, process::Stdio};

use axum::{Json, Router, http::StatusCode, routing::post};
use kernel::{ids::RunId, repos::Repo, runs::Job};
use serde_json::json;
use sqlx::{ConnectOptions as _, PgPool, types::Uuid};
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpStream},
    process::{Child, Command},
    time::{Duration, sleep, timeout},
};

use crate::{
    conversations::folder,
    git_host::{GitHost, TOKEN, Trouble},
    github::KEY,
    limits::{run_lock, until_a_query_waits},
    settings::{Folder, PRODUCT},
    work::Work,
};

/// Of a cluster that nobody asks anything.
const KUBECONFIG: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/it/kubeconfig.yaml");
const BROKEN_KUBECONFIG: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/tests/it/broken-kubeconfig.txt"
);

fn program(people: &str, pods: &str, database: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_geonosis"));
    command
        .arg("serve")
        .env("GEONOSIS_LISTEN", people)
        .env("GEONOSIS_PODS_LISTEN", pods)
        .env("GEONOSIS_KUBECONFIG", KUBECONFIG)
        .env("GEONOSIS_PERSON", "ada")
        .env("GEONOSIS_CONVERSATIONS", folder())
        .env("DATABASE_URL", database)
        .kill_on_drop(true);
    command
}

#[tokio::test]
async fn a_wrong_or_busy_address_is_named_before_the_database_is_opened() {
    let taken = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let busy = taken.local_addr().unwrap().to_string();
    let free = "127.0.0.1:0";
    // Nothing answers there, so opening the database would give another error.
    let database = "postgres://127.0.0.1:1/geonosis";
    for wrong in ["nonsense", &busy] {
        for (setting, mut command) in [
            ("GEONOSIS_LISTEN", program(wrong, free, database)),
            ("GEONOSIS_PODS_LISTEN", program(free, wrong, database)),
        ] {
            let output = command.output().await.unwrap();
            let error = String::from_utf8(output.stderr).unwrap();
            let expected = format!("cannot listen on {wrong}, the value of {setting}: ");
            assert!(error.starts_with(&expected), "{error}");
            assert!(!output.status.success());
        }
    }
}

#[tokio::test]
async fn the_side_for_pods_needs_its_address_and_its_cluster() {
    for missing in ["GEONOSIS_PODS_LISTEN", "GEONOSIS_KUBECONFIG"] {
        let mut command = program("127.0.0.1:0", "127.0.0.1:0", "postgres://127.0.0.1:1/a");
        let output = command.env_remove(missing).output().await.unwrap();
        let error = String::from_utf8(output.stderr).unwrap();
        assert!(error.starts_with(&format!("set {missing}, ")), "{error}");
        assert!(!output.status.success());
    }
}

#[tokio::test]
async fn the_folder_of_the_conversations_is_needed_and_core_can_write_there() {
    let database = "postgres://127.0.0.1:1/a";
    let mut command = program("127.0.0.1:0", "127.0.0.1:0", database);
    let unset = error_of(command.env_remove("GEONOSIS_CONVERSATIONS")).await;
    assert!(unset.starts_with("set GEONOSIS_CONVERSATIONS, "), "{unset}");
    let error = error_of(command.env("GEONOSIS_CONVERSATIONS", "/proc/none")).await;
    let expected = "cannot write in the folder of GEONOSIS_CONVERSATIONS: ";
    assert!(error.starts_with(expected), "{error}");
}

#[tokio::test]
async fn a_broken_kubeconfig_stays_out_of_the_error() {
    let mut command = program("127.0.0.1:0", "127.0.0.1:0", "postgres://127.0.0.1:1/a");
    command.env("GEONOSIS_KUBECONFIG", BROKEN_KUBECONFIG);
    let output = command.output().await.unwrap();
    let error = String::from_utf8(output.stderr).unwrap();
    assert_eq!(
        error,
        "the file of GEONOSIS_KUBECONFIG is not a kubeconfig\n"
    );
    assert!(!output.status.success());
}

/// What the program says when it does not start.
async fn error_of(command: &mut Command) -> String {
    let output = command.output().await.unwrap();
    assert!(!output.status.success());
    assert_eq!(output.stdout, b"");
    String::from_utf8(output.stderr).unwrap()
}

/// The program with every setting that core needs to work by itself.
pub(crate) fn with_core(database: &str, products: &Folder, key: &Path) -> Command {
    let mut command = program("127.0.0.1:0", "127.0.0.1:0", database);
    command
        .env("GEONOSIS_FACTORY", &products.0)
        .env("GEONOSIS_CORE", "10.42.0.1:4001")
        .env("GEONOSIS_GATEWAY", "10.42.0.1:4002")
        .env("GEONOSIS_RUN_LIMIT", "2")
        .env("GEONOSIS_GITHUB_APP", "42")
        .env("GEONOSIS_GITHUB_KEY_FILE", key)
        .env(
            "GEONOSIS_GITHUB_SECRET_FILE",
            products.with_secret("secret-of-the-client\n"),
        );
    command
}

#[tokio::test]
async fn core_needs_each_of_its_settings() {
    let products = Folder::new(&[("poggle", PRODUCT)]);
    for (missing, wrong) in [
        ("GEONOSIS_FACTORY", None),
        ("GEONOSIS_CORE", Some("core")),
        ("GEONOSIS_GATEWAY", Some("gateway")),
        ("GEONOSIS_RUN_LIMIT", Some("0")),
        ("GEONOSIS_GITHUB_APP", Some("geonosis")),
        ("GEONOSIS_GITHUB_KEY_FILE", None),
        ("GEONOSIS_GITHUB_SECRET_FILE", None),
        ("GEONOSIS_PODS_LISTEN", None),
        ("GEONOSIS_KUBECONFIG", None),
    ] {
        let command = || with_core("postgres://127.0.0.1:1/a", &products, Path::new(KUBECONFIG));
        let unset = error_of(command().env_remove(missing)).await;
        assert!(unset.starts_with(&format!("set {missing}, ")), "{unset}");
        if let Some(wrong) = wrong {
            let error = error_of(command().env(missing, wrong)).await;
            assert!(
                error.starts_with(&format!("{missing} is wrong: ")),
                "{error}"
            );
        }
    }
}

#[sqlx::test]
async fn the_key_stays_out_of_the_error(pool: PgPool) {
    let products = Folder::new(&[("poggle", PRODUCT)]);
    let key = products.0.join("key.pem");
    let words = "words of the key";
    let text = format!("-----BEGIN RSA PRIVATE KEY-----\n{words}\n-----END RSA PRIVATE KEY-----\n");
    fs::write(&key, &text).unwrap();
    let database = pool.connect_options().to_url_lossy();
    let error = error_of(&mut with_core(database.as_str(), &products, &key)).await;
    assert!(error.starts_with("cannot connect to GitHub: "), "{error}");
    assert!(!error.contains(words), "{error}");

    let not_a_path = Path::new(&text);
    let unread = error_of(&mut with_core(database.as_str(), &products, not_a_path)).await;
    assert!(
        unread.starts_with("cannot read the file of GEONOSIS_GITHUB_KEY_FILE: "),
        "{unread}"
    );
    assert!(!unread.contains(words), "{unread}");
}

#[sqlx::test]
async fn core_does_not_start_for_a_login_that_github_does_not_know(pool: PgPool) {
    let repos = ["ada/poggle", "ada/site", "ada/poggle-checks"];
    let repos = repos.map(|repo| Repo::parse(repo).unwrap());
    let host = GitHost::new(&repos.each_ref(), &KEY).await;
    let products = Folder::new(&[("poggle", &PRODUCT.replace("Ada", "nobody"))]);
    let key = products.0.join("key.pem");
    fs::write(&key, &*KEY).unwrap();
    let database = pool.connect_options().to_url_lossy();
    let mut command = with_core(database.as_str(), &products, &key);
    command
        .env("GEONOSIS_GITHUB_API", &host.address)
        .env("GEONOSIS_PERSON", "nobody");
    let error = error_of(&mut command).await;
    let expected = "cannot connect to GitHub: GitHub does not know the person `nobody`\n";
    assert_eq!(error, expected);
}

/// Says about every token that it belongs to the pod of this run.
async fn cluster_with(run: RunId) -> String {
    let user = json!({
        "username": "system:serviceaccount:runs:run",
        "extra": {"authentication.kubernetes.io/pod-name": [
            format!("run-{}-work", Uuid::from_u128(run.get()))
        ]},
    });
    let review = json!({
        "apiVersion": "authentication.k8s.io/v1",
        "kind": "TokenReview",
        "metadata": {},
        "spec": {},
        "status": {"authenticated": true, "audiences": ["core"], "user": user},
    });
    let path = "/apis/authentication.k8s.io/v1/tokenreviews";
    let app = Router::new().route(path, post(async || Json(review)));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    address
}

/// Core with the pod of a build at work, and the address for pods.
struct AtWork {
    child: Child,
    pods: SocketAddr,
    _settings: Folder,
}

impl AtWork {
    async fn start(pool: PgPool, host: &GitHost) -> Self {
        Self::start_with(pool, host, PRODUCT).await
    }

    async fn start_with(pool: PgPool, host: &GitHost, product: &str) -> Self {
        let database = pool.connect_options().to_url_lossy();
        let mut work = Work::new(pool).await;
        let is_build = |job: &Job| matches!(job, Job::Build { .. });
        let run = work.until_running(is_build).await;
        let settings = Folder::new(&[("poggle", product)]);
        let key = settings.0.join("key.pem");
        fs::write(&key, &*KEY).unwrap();
        let kubeconfig = settings.0.join("kubeconfig.yaml");
        let cluster = cluster_with(run).await;
        let text = fs::read_to_string(KUBECONFIG).unwrap();
        fs::write(&kubeconfig, text.replace("https://127.0.0.1:1", &cluster)).unwrap();

        let pods = free_address().await;
        let mut child = with_core(database.as_str(), &settings, &key)
            .env("GEONOSIS_PODS_LISTEN", pods.to_string())
            .env("GEONOSIS_KUBECONFIG", kubeconfig)
            .env("GEONOSIS_GITHUB_API", &host.address)
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        while !accepts(pods).await {
            assert_eq!(child.try_wait().unwrap(), None);
            sleep(Duration::from_millis(5)).await;
        }
        Self {
            child,
            pods,
            _settings: settings,
        }
    }

    async fn ask(&self, what: &str) -> TcpStream {
        let mut stream = TcpStream::connect(self.pods).await.unwrap();
        let request = format!(
            "{what} HTTP/1.1\r\nhost: geonosis\r\nauthorization: Bearer of-core\r\n\
            connection: close\r\ncontent-length: 0\r\n\r\n"
        );
        stream.write_all(request.as_bytes()).await.unwrap();
        stream
    }
}

async fn host() -> GitHost {
    let repos = ["ada/poggle", "ada/site", "ada/poggle-checks"];
    let repos = repos.map(|repo| Repo::parse(repo).unwrap());
    GitHost::new(&repos.each_ref(), &KEY).await
}

async fn stop(child: &Child, signal: &str) {
    let id = child.id().unwrap().to_string();
    let sent = Command::new("kill").args([signal, &id]).status().await;
    assert!(sent.unwrap().success());
}

#[sqlx::test]
async fn the_token_of_the_app_stays_out_of_the_log(pool: PgPool) {
    let host = host().await;
    host.set(Trouble::Git(StatusCode::BAD_GATEWAY));
    let mut core = AtWork::start(pool, &host).await;
    let mut stream = core.ask("POST /api/git/ada/poggle/git-upload-pack").await;
    let mut answer = String::new();
    stream.read_to_string(&mut answer).await.unwrap();
    assert!(answer.starts_with("HTTP/1.1 500"), "{answer}");
    core.child.start_kill().unwrap();
    let output = core.child.wait_with_output().await.unwrap();
    let log = String::from_utf8(output.stderr).unwrap();
    assert!(log.contains("GitHub answered 502"), "{log}");
    assert!(!log.contains(TOKEN), "{log}");
}

#[sqlx::test]
async fn core_says_which_mistake_it_works_without(pool: PgPool) {
    let host = host().await;
    let product = PRODUCT.replace("image", "picture");
    let mut core = AtWork::start_with(pool, &host, &product).await;
    // The address is open before core looked at the files.
    let mut stream = core.ask("GET /api/run/messages").await;
    stream.read_to_end(&mut Vec::new()).await.unwrap();
    core.child.start_kill().unwrap();
    let output = core.child.wait_with_output().await.unwrap();
    let log = String::from_utf8(output.stderr).unwrap();
    assert!(log.contains("core goes on with the version 1"), "{log}");
    assert!(log.contains("unknown field `picture`"), "{log}");
}

#[sqlx::test]
async fn an_agent_that_waits_does_not_hold_up_the_end(pool: PgPool) {
    let host = host().await;
    let mut core = AtWork::start(pool, &host).await;
    // The address is open before core answers.
    let mut first = core.ask("GET /api/run/messages").await;
    let mut ready = String::new();
    first.read_to_string(&mut ready).await.unwrap();
    assert!(ready.starts_with("HTTP/1.1 200"), "{ready}");

    let mut stream = core.ask("GET /api/run/messages?wait=true").await;
    let waits = timeout(Duration::from_secs(1), stream.read_u8()).await;
    waits.unwrap_err();

    stop(&core.child, "-TERM").await;
    let mut answer = String::new();
    stream.read_to_string(&mut answer).await.unwrap();
    assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
    assert!(answer.ends_with(r#"{"items":[]}"#), "{answer}");
    let ended = timeout(Duration::from_secs(3), core.child.wait()).await;
    assert!(ended.unwrap().unwrap().success());
}

#[sqlx::test]
async fn a_machine_without_pods_serves_people(pool: PgPool) {
    let people = free_address().await;
    let database = pool.connect_options().to_url_lossy();
    let mut command = program(&people.to_string(), "", database.as_str());
    command
        .env_remove("GEONOSIS_PODS_LISTEN")
        .env_remove("GEONOSIS_KUBECONFIG");
    let mut child = command.spawn().unwrap();
    while !accepts(people).await {
        assert_eq!(child.try_wait().unwrap(), None);
        sleep(Duration::from_millis(5)).await;
    }
}

#[tokio::test]
async fn without_sign_in_no_other_machine_gets_in() {
    let database = "postgres://127.0.0.1:1/geonosis";
    for is_alone in [true, false] {
        let mut command = program("0.0.0.0:0", "127.0.0.1:0", database);
        if is_alone {
            command
                .env_remove("GEONOSIS_PODS_LISTEN")
                .env_remove("GEONOSIS_KUBECONFIG");
        }
        let error = error_of(&mut command).await;
        let expected =
            "without GEONOSIS_GITHUB_APP nobody has to sign in, so GEONOSIS_LISTEN cannot be ";
        assert!(error.starts_with(expected), "{error}");
    }
}

#[tokio::test]
async fn an_empty_secret_is_no_secret() {
    let products = Folder::new(&[("poggle", PRODUCT)]);
    let mut command = with_core("postgres://127.0.0.1:1/a", &products, Path::new(KUBECONFIG));
    products.with_secret("\n");
    let error = error_of(&mut command).await;
    assert_eq!(error, "the file of GEONOSIS_GITHUB_SECRET_FILE is empty\n");
}

#[tokio::test]
async fn an_empty_login_is_refused_before_the_database_is_opened() {
    let mut command = program(
        "127.0.0.1:0",
        "127.0.0.1:0",
        "postgres://127.0.0.1:1/geonosis",
    );
    let output = command.env("GEONOSIS_PERSON", "").output().await.unwrap();
    let error = String::from_utf8(output.stderr).unwrap();
    assert_eq!(error, "GEONOSIS_PERSON is wrong: a login cannot be empty\n");
    assert!(!output.status.success());
}

async fn free_address() -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    listener.local_addr().unwrap()
}

async fn accepts(address: SocketAddr) -> bool {
    TcpStream::connect(address).await.is_ok()
}

/// Another program can take a free address before ours does. Then ours ends, and this
/// tries again.
#[expect(clippy::panic, reason = "it fails the test that called it")]
async fn start(pool: &PgPool) -> (Child, SocketAddr, SocketAddr) {
    let database = pool.connect_options().to_url_lossy();
    for _ in 0..3 {
        let (people, pods) = (free_address().await, free_address().await);
        let mut command = program(&people.to_string(), &pods.to_string(), database.as_str());
        let mut child = command.spawn().unwrap();
        while child.try_wait().unwrap().is_none() {
            if accepts(people).await && accepts(pods).await {
                return (child, people, pods);
            }
            sleep(Duration::from_millis(5)).await;
        }
    }
    panic!("the program does not start");
}

#[sqlx::test]
async fn a_signal_to_stop_lets_an_open_request_end_first(pool: PgPool) {
    for signal in ["-TERM", "-INT"] {
        let (mut child, people, pods) = start(&pool).await;
        let blocked = run_lock(&pool, "lock table issue").await;
        let mut stream = TcpStream::connect(people).await.unwrap();
        let request = "GET /api/issues HTTP/1.1\r\nhost: localhost\r\n\r\n";
        stream.write_all(request.as_bytes()).await.unwrap();
        until_a_query_waits(&pool).await;

        stop(&child, signal).await;
        while accepts(people).await || accepts(pods).await {
            sleep(Duration::from_millis(5)).await;
        }
        blocked.rollback().await.unwrap();

        let mut answer = String::new();
        stream.read_to_string(&mut answer).await.unwrap();
        assert!(answer.starts_with("HTTP/1.1 200"), "{signal}: {answer}");
        assert!(child.wait().await.unwrap().success(), "{signal}");
    }
}

#[sqlx::test]
async fn an_open_page_does_not_hold_up_the_end(pool: PgPool) {
    let (mut child, people, _) = start(&pool).await;
    let mut page = TcpStream::connect(people).await.unwrap();
    let request = "GET /api/signals HTTP/1.1\r\nhost: localhost\r\n\r\n";
    page.write_all(request.as_bytes()).await.unwrap();
    assert!(page.read(&mut [0; 1024]).await.unwrap() > 0);

    stop(&child, "-TERM").await;
    let ended = timeout(Duration::from_secs(3), child.wait()).await;
    assert!(ended.unwrap().unwrap().success());
}
