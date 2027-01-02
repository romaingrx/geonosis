//! The hidden checks from start to end, with the real core and the real `geo`.

use std::{
    env, fs,
    net::SocketAddr,
    path::{Path, PathBuf},
    process::Output,
    sync::Arc,
    time::Duration,
};

use api::{
    checks::FilePath,
    maps::MapDifference,
    runs::{ADDRESS, GATEWAY, GATEWAY_TOKEN_FILE, RunResult, TOKEN_FILE},
};
use axum::Router;
use geo::product;
use kernel::{commits::CommitHash, ids::RunId, repos::Commits, runs::Job};
use server::{products::Products, signals::Signals};
use sqlx::{PgPool, types::Json};
use tokio::{net::TcpListener, process::Command};
use uuid::Uuid;

use crate::{
    conversations::conversations,
    git_host::GitHost,
    github::{KEY, connect},
    tokens::{Known, OF_CORE, ProductAt},
    work::{Real, Work, checks_repo, repo},
};

const MAP: &str = r#"
unmapped = []
safeguards = []

[parts.fold]
purpose = "Folds constants"
owner = "ada"
folders = ["fold"]
uses = []
"#;
const MANIFEST: &str = "[package]\nname = \"fold\"";
const RIGHT: &str = "#!/bin/sh\necho 5";
/// `folds` is the check that the run before has written.
pub(crate) const CHECK: &str = r#"#!/bin/sh
folded=$(cd "$(mktemp -d)" && "$PRODUCT_COMMAND" 2+3)
echo "SECRET: 2+3 is $folded"
case $1 in
  folds) [ "$folded" = 5 ] ;;
  answers) [ -n "$folded" ] ;;
  *) exit 2 ;;
esac"#;

/// Every build of the workspace puts it beside the program of core.
pub(crate) fn geo() -> PathBuf {
    let geo = Path::new(env!("CARGO_BIN_EXE_geonosis")).with_file_name("geo");
    assert!(geo.exists(), "build the package geo too");
    geo
}

pub(crate) struct Ended {
    pub(crate) outcome: String,
    pub(crate) report: RunResult,
    pub(crate) summary: String,
}

pub(crate) async fn ended(work: &Work, run: RunId) -> Ended {
    let (outcome, Json(report), summary) =
        sqlx::query_as("select outcome::text, report, summary from run where id = $1")
            .bind(Uuid::from_u128(run.get()))
            .fetch_one(&work.pool)
            .await
            .unwrap();
    Ended {
        outcome,
        report,
        summary,
    }
}

/// Lets core and `geo` check a change to the map, the manifest and the program.
async fn check(pool: PgPool, changed: [&str; 3]) -> Ended {
    checked(Work::new(pool).await, changed).await
}

async fn checked(mut work: Work, changed: [&str; 3]) -> Ended {
    let host = GitHost::new(&[&repo(), &checks_repo()], &KEY).await;
    let commit = |parents: &[&CommitHash], [map, manifest, program]: [&str; 3]| {
        let files = [
            ("architecture.toml", map.as_bytes()),
            ("fold/Cargo.toml", manifest.as_bytes()),
            ("fold/program", program.as_bytes()),
        ];
        host.commit(&repo(), parents, "Fold", &files)
    };
    let base = commit(&[], [MAP, MANIFEST, "#!/bin/sh"]);
    let head = commit(&[&base], changed);
    let start = host.commit(&checks_repo(), &[], "Start", &[]);
    let checks = [("check", CHECK.as_bytes())];
    let checks = host.commit(&checks_repo(), &[&start], "Checks", &checks);
    let checks = host.executable(&checks_repo(), &checks, "check");

    work.main = Commits::from([(repo(), base), (checks_repo(), start)]);
    work.real = Some(Real {
        earlier: Vec::new(),
        head,
        checks,
    });
    let run = work
        .until_running(|job| matches!(job, Job::Check { .. } | Job::Compare { .. }))
        .await;
    let output = geo_works(&work, &host, run, None).await;
    assert!(output.status.success(), "{output:?}");
    assert_eq!(
        [output.stdout, output.stderr].concat(),
        b"",
        "the log is empty"
    );
    ended(&work, run).await
}

/// Does this run with the real `geo`, against the real product or one that answers with this app.
pub(crate) async fn geo_works(
    work: &Work,
    host: &GitHost,
    run: RunId,
    fake: Option<Router>,
) -> Output {
    let folder = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(Uuid::new_v4().to_string());
    let (pod, built, token) = (
        folder.join("pod"),
        folder.join("product"),
        folder.join("token"),
    );
    fs::create_dir_all(&pod).unwrap();
    fs::create_dir(&built).unwrap();
    fs::write(&token, OF_CORE).unwrap();
    let product = match fake {
        Some(app) => listen(app).await,
        None => product(built).await,
    };
    let github = connect(host, [repo(), checks_repo()].into()).await;
    let core = listen(server::pods_app(
        work.pool.clone(),
        Arc::new(Known::of(run)),
        Arc::new(ProductAt(Some(product))),
        Products::from_iter([work.product.clone()]),
        github.unwrap(),
        conversations(),
        Signals::default(),
    ));

    let geo = geo();
    let path = env::var("PATH").unwrap();
    let output = Command::new(&geo)
        .arg("work")
        .current_dir(&pod)
        .env(
            "PATH",
            format!("{}:{path}", geo.parent().unwrap().display()),
        )
        .env(ADDRESS, format!("http://{}", core.await))
        .env(TOKEN_FILE, &token)
        .env(GATEWAY, "http://gateway")
        .env(GATEWAY_TOKEN_FILE, &token)
        .output()
        .await
        .unwrap();
    fs::remove_dir_all(&folder).unwrap();
    output
}

async fn listen(app: Router) -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    address
}

/// A pod that builds what it gets, unless the program says that it is broken.
async fn product(folder: PathBuf) -> SocketAddr {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let settings = product::Settings {
        build: "! grep broken fold/program && chmod +x fold/program".to_owned(),
        program: FilePath::try_from("fold/program".to_owned()).unwrap(),
        folder,
        build_limit: Duration::from_secs(10),
        question_limit: Duration::from_secs(10),
    };
    tokio::spawn(product::serve(listener, settings));
    address
}

fn map_of(report: &RunResult) -> Option<&[MapDifference]> {
    if let RunResult::Checked { map, .. } | RunResult::Compared { map } = report {
        Some(map)
    } else {
        None
    }
}

#[sqlx::test]
async fn a_right_change_passes_and_shows_its_new_library(pool: PgPool) {
    let manifest = format!("{MANIFEST}\n[dependencies]\nserde = \"1\"");
    let checked = check(pool, [MAP, &manifest, RIGHT]).await;
    assert_eq!(checked.outcome, "passed", "{}", checked.summary);
    let added = MapDifference::LibraryAdded {
        part: "fold".to_owned(),
        library: "serde".to_owned(),
    };
    assert_eq!(map_of(&checked.report), Some(&[added][..]));
}

#[sqlx::test]
async fn a_change_with_a_mistake_fails(pool: PgPool) {
    let checked = check(pool, [MAP, MANIFEST, "#!/bin/sh\necho 6"]).await;
    assert_eq!(checked.outcome, "failed");
    assert_eq!(map_of(&checked.report), Some(&[][..]));
    assert!(
        checked.summary.contains("SECRET: 2+3 is 6"),
        "{}",
        checked.summary
    );
}

#[sqlx::test]
async fn a_change_with_a_wrong_map_fails(pool: PgPool) {
    let map = MAP.replace("\"fold\"]", "\"folding\"]");
    let checked = check(pool, [&map, MANIFEST, RIGHT]).await;
    assert_eq!(checked.outcome, "failed");
    assert_eq!(checked.report, RunResult::Failed);
    assert!(
        checked.summary.contains("fold/Cargo.toml"),
        "{}",
        checked.summary
    );
}

#[sqlx::test]
async fn a_comparison_finds_the_map_change_and_runs_no_code(pool: PgPool) {
    let manifest = format!("{MANIFEST}\n[dependencies]\nserde = \"1\"");
    // A check would fail, because this does not build.
    let program = "#!/bin/sh\n# broken";
    let work = Work::with_repo_checks(pool).await;
    let compared = checked(work, [MAP, &manifest, program]).await;
    assert_eq!(compared.outcome, "passed", "{}", compared.summary);
    let added = MapDifference::LibraryAdded {
        part: "fold".to_owned(),
        library: "serde".to_owned(),
    };
    assert_eq!(compared.report, RunResult::Compared { map: vec![added] });
}

#[sqlx::test]
async fn a_comparison_finds_a_changed_file_that_is_guarded(pool: PgPool) {
    let map = MAP.replace("safeguards = []", "safeguards = [\"fold/program\"]");
    let work = Work::with_repo_checks(pool).await;
    let compared = checked(work, [&map, MANIFEST, RIGHT]).await;
    assert_eq!(compared.outcome, "passed", "{}", compared.summary);
    let changed = MapDifference::SafeguardChanged {
        file: "fold/program".to_owned(),
    };
    assert!(map_of(&compared.report).unwrap().contains(&changed));
}

#[sqlx::test]
async fn a_comparison_of_a_wrong_map_fails_and_says_why(pool: PgPool) {
    let map = MAP.replace("\"fold\"]", "\"folding\"]");
    let work = Work::with_repo_checks(pool).await;
    let compared = checked(work, [&map, MANIFEST, RIGHT]).await;
    assert_eq!(compared.outcome, "failed");
    assert_eq!(compared.report, RunResult::Failed);
    assert!(
        compared.summary.contains("fold/Cargo.toml"),
        "{}",
        compared.summary
    );
}
