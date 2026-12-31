//! The hidden checks, run by the real `geo` against a real product.

use std::{env, fs, process::Output, time::Duration};

use api::{
    checks::{BuildAnswer, FilePath},
    commits::{CommitHash, RepoCommit},
    maps::MapDifference,
    repos::RepoName,
    runs::{
        ADDRESS, CheckResult, GATEWAY, GATEWAY_TOKEN_FILE, HandIn, Job, RunResult, TOKEN_FILE,
        Verdict, Work,
    },
};
use axum::{Json, Router, routing::put};
use geo::product;
use tokio::{net::TcpListener, process::Command, spawn};

use crate::world::{World, in_seconds, shell};

/// It keeps all that it learns, and leaves a file that a careless check would run.
const PROGRAM: &str = "{ echo \"$@\"; cat; env; find . -type f -print -exec cat {} +; } >>LEARNED
  touch json.py; case $1 in fold) echo 5 ;; hang) sleep 60 ;; crash) kill -SEGV $$ ;;
  *) echo no >&2; exit 3 ;; esac";

/// Each check ends well, or shows with its own code what it found.
const CHECK: &str = r#"echo "SECRET of $1"
start=$PWD
cd "$(mktemp -d)"
case $1 in
  right) [ "$("$PRODUCT_COMMAND" fold)" = 5 ] ;;
  refused) ! "$PRODUCT_COMMAND" other ;;
  tidy) "$PRODUCT_COMMAND" fold && [ -e json.py ] && [ -z "$(ls -A "$start")" ] ;;
  wrong) [ "$("$PRODUCT_COMMAND" fold)" = 6 ] ;;
  hung) ! "$PRODUCT_COMMAND" hang ;;
  impatient) ! timeout 0.5 "$PRODUCT_COMMAND" hang ;;
  crashed) ! "$PRODUCT_COMMAND" crash ;;
  silent) ;;
  dying) "$PRODUCT_COMMAND" hang & sleep 0.5; kill -SEGV $$ ;;
  at-start) cd "$start" && ! "$PRODUCT_COMMAND" fold ;;
  at-home) cd "$(dirname "$0")" && ! "$PRODUCT_COMMAND" fold ;;
  unasked) mkdir empty && ! "$PRODUCT_COMMAND" fold ;;
  *) "$PRODUCT_COMMAND" fold; exit 2 ;;
esac"#;

const ADDED: &str = r#"[{"kind": "library_added", "part": "fold", "library": "serde"}]"#;

struct Bench {
    world: World,
}

impl Bench {
    /// `diff` stands in for `geonosis map diff`.
    async fn new(name: &str, checks: Option<&str>, program: &str, diff: &str) -> Self {
        let world = World::new(name).await;
        let learned = world.path("learned").display().to_string();
        let program = program.replace("LEARNED", &learned);
        let commit = |repo: &str, path: &str, text: Option<&str>| {
            let folder = world.path("core").join(repo);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("new"), text.unwrap_or_default()).unwrap();
            let path = if text.is_some() { path } else { "other" };
            shell(
                &folder,
                &format!(
                    "[ -e HEAD ] || git init --quiet --bare .
                    file=$(git hash-object -w new)
                    tree=$(printf '100755 blob %s\\t{path}\\n' $file | git mktree)
                    parent=$(git rev-parse --verify --quiet main~1 || true)
                    commit=$(git -c user.name=Ada -c user.email=ada@example.com \
                        commit-tree -m new ${{parent:+-p $parent}} $tree)
                    git update-ref refs/heads/new $commit
                    echo $commit"
                ),
            )
        };
        let head = commit("ada/poggle", "program", Some(&program));
        let checks = commit("ada/poggle-checks", "check", checks);
        let tools = world.path("tools");
        fs::create_dir(&tools).unwrap();
        fs::write(tools.join("geonosis"), format!("#!/bin/sh\n{diff}")).unwrap();
        shell(&tools, "chmod +x geonosis");

        let of = |repo: &str, hash: &str| RepoCommit {
            repo: RepoName(repo.to_owned()),
            commit: CommitHash(hash.to_owned()),
        };
        let base = world.base.clone();
        world.assign(|assignment| {
            assignment.job = Job::Check;
            assignment.code = vec![of("ada/poggle", &base)];
            assignment.change = vec![of("ada/poggle", &head)];
            assignment.checks = Some(of("ada/poggle-checks", &checks));
            assignment.expires_at = in_seconds(600);
            assignment.work = Work::Check {
                address: String::new(),
                names: Vec::new(),
            };
        });
        Self { world }
    }

    async fn right(name: &str) -> Self {
        Self::new(name, Some(&script(CHECK)), &script(PROGRAM), "echo '[]'").await
    }

    /// Runs these checks against a product pod that answers with this app.
    async fn run(&self, wanted: &[&str], pod: Pod) -> Output {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let at = format!("http://{}", listener.local_addr().unwrap());
        match pod {
            Pod::Real => {
                let folder = self.world.path("product");
                fs::create_dir(&folder).unwrap();
                let settings = product::Settings {
                    build: "! grep -q broken program && cp program built".to_owned(),
                    program: FilePath::try_from("built".to_owned()).unwrap(),
                    folder,
                    build_limit: Duration::from_secs(10),
                    question_limit: Duration::from_secs(2),
                };
                spawn(product::serve(listener, settings));
            }
            Pod::Fake(app) => {
                spawn(async { axum::serve(listener, app).await.unwrap() });
            }
        }
        self.world.assign(|assignment| {
            if let Work::Check { address, names, .. } = &mut assignment.work {
                *address = at;
                *names = wanted.iter().map(|name| (*name).to_owned()).collect();
            }
        });
        let settings = &self.world.settings;
        let path = env::var("PATH").unwrap();
        Command::new(env!("CARGO_BIN_EXE_geo"))
            .arg("work")
            .current_dir(&settings.folder)
            .env(
                "PATH",
                format!("{}:{path}", self.world.path("tools").display()),
            )
            .env(ADDRESS, &settings.address)
            .env(TOKEN_FILE, self.world.path("token"))
            .env(GATEWAY, "http://gateway")
            .env(GATEWAY_TOKEN_FILE, self.world.path("gateway-token"))
            .output()
            .await
            .unwrap()
    }

    async fn result(&self, wanted: &[&str], pod: Pod) -> HandIn {
        let output = self.run(wanted, pod).await;
        assert!(output.status.success(), "{output:?}");
        let text = [output.stdout, output.stderr].concat();
        assert_eq!(String::from_utf8(text).unwrap(), "", "the log is empty");
        let [handed_in] = self.world.handed_in().try_into().unwrap();
        handed_in
    }

    async fn assert_broke_off(&self, pod: Pod, reason: &str) {
        let output = self.run(&["right"], pod).await;
        assert!(!output.status.success());
        let errors = String::from_utf8(output.stderr).unwrap();
        assert!(errors.contains(reason), "{errors}");
        let [handed_in] = self.world.handed_in().try_into().unwrap();
        assert_eq!(handed_in.result, RunResult::BrokeOff);
        assert!(handed_in.summary.contains(reason), "{}", handed_in.summary);
    }
}

enum Pod {
    Real,
    Fake(Router),
}

fn script(text: &str) -> String {
    format!("#!/bin/sh\n{text}\n")
}

fn verdicts(handed_in: &HandIn) -> Vec<(&str, Verdict)> {
    let RunResult::Checked { results, .. } = &handed_in.result else {
        return Vec::new();
    };
    results
        .iter()
        .map(|CheckResult { name, verdict }| (name.as_str(), *verdict))
        .collect()
}

#[tokio::test]
async fn every_check_gets_the_verdict_that_it_proves() {
    let bench = Bench::right("verdicts").await;
    let expected = [
        ("right", Verdict::Passed),
        ("refused", Verdict::Passed),
        ("tidy", Verdict::Passed),
        ("wrong", Verdict::Failed),
        ("hung", Verdict::Failed),
        ("impatient", Verdict::Failed),
        ("crashed", Verdict::Failed),
        ("silent", Verdict::Broken),
        ("dying", Verdict::Broken),
        ("at-start", Verdict::Broken),
        ("at-home", Verdict::Broken),
        ("unasked", Verdict::Broken),
        ("missing", Verdict::Broken),
    ];
    let handed_in = bench
        .result(&expected.map(|(name, _)| name), Pod::Real)
        .await;
    assert_eq!(verdicts(&handed_in), expected);
    for reason in [
        "wrong: exit status: 1\nSECRET of wrong",
        "hung: the product took too long",
        "impatient: the check did not wait",
        "crashed: the product crashed",
        "silent: the check never asked the product",
        "at-start: the check cannot ask this: it needs a new folder",
        "at-home: the check cannot ask this: it needs a new folder",
        "unasked: the check cannot ask this",
        "missing: exit status: 2",
    ] {
        assert!(handed_in.summary.contains(reason), "{}", handed_in.summary);
    }
    assert!(
        !handed_in.summary.contains("right"),
        "{}",
        handed_in.summary
    );

    let change = fs::read_dir(bench.world.path("pod/ada/poggle")).unwrap();
    let names: Vec<_> = change.map(|entry| entry.unwrap().file_name()).collect();
    assert_eq!(names, [".git"], "the change stays data");
    let left = fs::read_dir(bench.world.path("pod")).unwrap().count();
    assert_eq!(left, 1, "only the repos stay");
    let learned = fs::read_to_string(bench.world.path("learned")).unwrap();
    assert!(learned.contains("fold"), "{learned}");
    let secrets = expected.map(|(name, _)| name).into_iter().chain(["SECRET"]);
    for secret in secrets {
        assert!(!learned.contains(secret), "{secret}: {learned}");
    }
}

#[tokio::test]
async fn the_change_to_the_map_is_handed_in() {
    let diff = format!(
        "test \"$1 $2 $#\" = 'map diff 4' && git cat-file -e $3 && git cat-file -e $4 && echo '{ADDED}'"
    );
    let bench = Bench::new("map", Some(&script(CHECK)), &script(PROGRAM), &diff).await;
    let handed_in = bench.result(&["right"], Pod::Real).await;
    let RunResult::Checked { map, .. } = &handed_in.result else {
        panic!("{handed_in:?}");
    };
    let added = MapDifference::LibraryAdded {
        part: "fold".to_owned(),
        library: "serde".to_owned(),
    };
    assert_eq!(*map, [added]);
    assert_eq!(handed_in.summary, "Every hidden check passed.");
}

#[tokio::test]
async fn a_map_that_is_not_true_fails_the_change() {
    let diff = "echo 'fold uses serde' >&2; exit 3";
    let bench = Bench::new("untrue", Some(&script(CHECK)), &script(PROGRAM), diff).await;
    let handed_in = bench.result(&["right"], Pod::Real).await;
    assert_eq!(handed_in.result, RunResult::Failed);
    assert!(handed_in.summary.ends_with("fold uses serde\n"));
}

#[tokio::test]
async fn a_map_that_nobody_could_compare_breaks_the_run() {
    let diff = "echo 'git failed' >&2; exit 1";
    let bench = Bench::new("no_map", Some(&script(CHECK)), &script(PROGRAM), diff).await;
    bench.assert_broke_off(Pod::Real, "git failed").await;
}

#[tokio::test]
async fn a_change_that_does_not_build_fails() {
    let bench = Bench::new("no_build", Some(&script(CHECK)), "broken", "echo '[]'").await;
    let handed_in = bench.result(&["right"], Pod::Real).await;
    assert_eq!(handed_in.result, RunResult::Failed);
    assert!(handed_in.summary.starts_with("The product does not build."));
}

#[tokio::test]
async fn checks_without_their_program_are_broken() {
    let bench = Bench::new("no_program", None, &script(PROGRAM), "echo '[]'").await;
    let handed_in = bench.result(&["right"], Pod::Real).await;
    assert_eq!(verdicts(&handed_in), [("right", Verdict::Broken)]);
}

#[tokio::test]
async fn a_product_that_nobody_reaches_says_nothing() {
    let bench = Bench::right("unreachable").await;
    let builds = Router::new().route("/code/{commit}", put(async || Json(BuildAnswer::Built)));
    let handed_in = bench.result(&["refused"], Pod::Fake(builds)).await;
    assert_eq!(verdicts(&handed_in), [("refused", Verdict::Broken)]);
}

#[tokio::test]
async fn git_says_nothing_about_the_checks_that_it_cannot_get() {
    let bench = Bench::right("no_checks").await;
    bench.world.assign(|assignment| {
        assignment.checks.as_mut().unwrap().commit = CommitHash("1".repeat(40));
    });
    let output = bench.run(&["right"], Pod::Real).await;
    let errors = String::from_utf8(output.stderr).unwrap();
    assert_eq!(errors.trim_end(), "cannot get the hidden checks");
    let [handed_in] = bench.world.handed_in().try_into().unwrap();
    assert_eq!(handed_in.summary, "cannot get the hidden checks");
}

#[tokio::test]
async fn a_pod_without_a_product_breaks_the_run() {
    let bench = Bench::right("no_pod").await;
    let nothing = Pod::Fake(Router::new());
    bench.assert_broke_off(nothing, "404").await;
}

#[tokio::test]
async fn checks_without_time_left_are_broken_and_handed_in() {
    let bench = Bench::right("no_time").await;
    bench
        .world
        .assign(|assignment| assignment.expires_at = in_seconds(60));
    let handed_in = bench.result(&["right"], Pod::Real).await;
    assert_eq!(verdicts(&handed_in), [("right", Verdict::Broken)]);
    assert!(handed_in.summary.contains("no time was left"));
}

#[tokio::test]
async fn geo_waits_until_core_knows_the_product_pod() {
    let bench = Bench::right("no_address").await;
    bench.world.go_silent_for(2);
    let handed_in = bench.result(&["right"], Pod::Real).await;
    assert_eq!(verdicts(&handed_in), [("right", Verdict::Passed)]);
}
