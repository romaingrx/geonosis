//! Starts the real program, because only it has settings, signals and an exit code.

use std::net::SocketAddr;

use sqlx::{ConnectOptions as _, PgPool};
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpStream},
    process::{Child, Command},
    time::{Duration, sleep},
};

use crate::limits::{run_lock, until_a_query_waits};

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
        let request = "GET /api/issues HTTP/1.1\r\nhost: geonosis\r\n\r\n";
        stream.write_all(request.as_bytes()).await.unwrap();
        until_a_query_waits(&pool).await;

        let id = child.id().unwrap().to_string();
        let sent = Command::new("kill").args([signal, &id]).status().await;
        assert!(sent.unwrap().success());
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
