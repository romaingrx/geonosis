//! New checks, tried on main and on a stub by the real core and the real `geo`.

use api::{
    checks::BuildAnswer,
    runs::{CheckKind, RunResult, Verdict},
};
use axum::{Json, Router, routing::put};
use kernel::{ids::RunId, repos::Commits, runs::Job};
use sqlx::PgPool;

use crate::{
    check::{CHECK, Ended, ended, geo_works},
    git_host::GitHost,
    github::KEY,
    work::{Real, Work, checks_repo, repo},
};

type Written = &'static [(&'static str, CheckKind)];

const NEW: Written = &[("folds", CheckKind::New)];
const GUARD: Written = &[("folds", CheckKind::Guard)];

struct Trial {
    host: GitHost,
    work: Work,
    run: RunId,
}

impl Trial {
    /// Main answers with the first word, and the stub changes it to the second one.
    async fn new(pool: PgPool, written: Written, on_main: &str, on_stub: &str) -> Self {
        let patch = format!(
            "--- a/fold/program\n+++ b/fold/program\n@@ -1,2 +1,2 @@\n #!/bin/sh\n-echo {on_main}\n+echo {on_stub}\n"
        );
        Self::with_patch(pool, written, on_main, &patch).await
    }

    async fn with_patch(pool: PgPool, written: Written, on_main: &str, patch: &str) -> Self {
        let host = GitHost::new(&[&repo(), &checks_repo()], &KEY).await;
        let program = format!("#!/bin/sh\necho {on_main}\n");
        let main = [("fold/program", program.as_bytes())];
        let main = host.commit(&repo(), &[], "Main", &main);
        let start = host.commit(&checks_repo(), &[], "Start", &[]);
        let checks = [
            ("check", CHECK.as_bytes()),
            ("stub.patch", patch.as_bytes()),
        ];
        let checks = host.commit(&checks_repo(), &[&start], "Checks", &checks);
        let checks = host.executable(&checks_repo(), &checks, "check");

        let mut work = Work::new(pool).await;
        work.main = Commits::from([(repo(), main.clone()), (checks_repo(), start)]);
        work.written = written.to_vec();
        work.real = Some(Real {
            earlier: Vec::new(),
            head: main.clone(),
            checks,
        });
        let run = work
            .until_running(|job| matches!(job, Job::TryChecks { .. }))
            .await;
        // The run keeps the commit that was saved with it.
        let later = [("fold/program", &b"broken"[..])];
        let later = host.commit(&repo(), &[&main], "Later", &later);
        host.set_main(&repo(), &later);
        work.main.insert(repo(), later);
        Self { host, work, run }
    }

    async fn ends(&self) -> Ended {
        let output = geo_works(&self.work, &self.host, self.run, None).await;
        assert!(output.status.success(), "{output:?}");
        let log = [output.stdout, output.stderr].concat();
        assert_eq!(log, b"", "the log is empty");
        ended(&self.work, self.run).await
    }

    async fn breaks(&self, fake: Option<Router>, reason: &str) {
        let output = geo_works(&self.work, &self.host, self.run, fake).await;
        assert!(!output.status.success(), "{output:?}");
        let errors = String::from_utf8(output.stderr).unwrap();
        assert!(errors.starts_with(reason), "{errors}");
        let ended = ended(&self.work, self.run).await;
        assert_eq!(
            (ended.outcome.as_str(), ended.report),
            ("broken", RunResult::BrokeOff)
        );
        assert!(ended.summary.starts_with(reason), "{}", ended.summary);
    }
}

fn verdicts(report: &RunResult) -> Vec<(&str, Verdict, Verdict)> {
    let RunResult::Tried { checks, .. } = report else {
        return Vec::new();
    };
    let one = checks.iter();
    one.map(|check| (check.name.as_str(), check.on_main, check.on_stub))
        .collect()
}

#[sqlx::test]
async fn a_check_that_needs_the_feature_is_good(pool: PgPool) {
    let trial = Trial::new(pool, NEW, "nothing", "0").await.ends().await;
    assert_eq!(trial.outcome, "passed", "{}", trial.summary);
    let expected = [("folds", Verdict::Failed, Verdict::Failed)];
    assert_eq!(verdicts(&trial.report), expected);
    for said in ["2+3 is nothing", "2+3 is 0"] {
        assert!(trial.summary.contains(said), "{}", trial.summary);
    }
}

#[sqlx::test]
async fn each_check_gets_its_own_verdicts(pool: PgPool) {
    let written: Written = &[("folds", CheckKind::New), ("answers", CheckKind::Guard)];
    let trial = Trial::new(pool, written, "nothing", "5").await.ends().await;
    let expected = [
        ("folds", Verdict::Failed, Verdict::Passed),
        ("answers", Verdict::Passed, Verdict::Passed),
    ];
    assert_eq!(verdicts(&trial.report), expected);
}

#[sqlx::test]
async fn a_new_check_that_passes_on_main_is_weak(pool: PgPool) {
    let trial = Trial::new(pool, NEW, "5", "0").await.ends().await;
    assert_eq!(trial.outcome, "failed");
    let expected = [("folds", Verdict::Passed, Verdict::Failed)];
    assert_eq!(verdicts(&trial.report), expected);
}

#[sqlx::test]
async fn a_new_check_that_passes_on_the_stub_is_weak(pool: PgPool) {
    let trial = Trial::new(pool, NEW, "nothing", "5").await.ends().await;
    assert_eq!(trial.outcome, "failed");
    let expected = [("folds", Verdict::Failed, Verdict::Passed)];
    assert_eq!(verdicts(&trial.report), expected);
}

#[sqlx::test]
async fn a_guard_that_passes_on_main_is_good(pool: PgPool) {
    let trial = Trial::new(pool, GUARD, "5", "0").await.ends().await;
    assert_eq!(trial.outcome, "passed", "{}", trial.summary);
}

#[sqlx::test]
async fn a_guard_that_fails_on_main_is_weak(pool: PgPool) {
    let trial = Trial::new(pool, GUARD, "nothing", "5").await.ends().await;
    assert_eq!(trial.outcome, "failed");
}

#[sqlx::test]
async fn a_stub_that_does_not_apply_is_the_fault_of_the_checks(pool: PgPool) {
    let trial = Trial::with_patch(pool, NEW, "nothing", "no patch").await;
    let trial = trial.ends().await;
    assert_eq!(
        (trial.outcome.as_str(), trial.report),
        ("failed", RunResult::Failed)
    );
    assert!(trial.summary.starts_with("`stub.patch` does not apply."));
}

#[sqlx::test]
async fn a_stub_that_does_not_build_is_the_fault_of_the_checks(pool: PgPool) {
    // The build prints this line.
    let broken = format!("broken {}", "x".repeat(20_000));
    let trial = Trial::new(pool, NEW, "nothing", &broken).await.ends().await;
    assert_eq!(
        (trial.outcome.as_str(), trial.report),
        ("failed", RunResult::Failed)
    );
    let summary = trial.summary;
    assert!(summary.starts_with("The product does not build with"));
    assert!(
        summary.ends_with("the build failed: exit status: 1"),
        "{summary}"
    );
    assert!(summary.len() < 10_000, "the next author reads all of it");
}

#[sqlx::test]
async fn a_stub_that_no_disk_takes_is_the_fault_of_the_checks(pool: PgPool) {
    let long = "x".repeat(300);
    let patch = format!("--- /dev/null\n+++ b/{long}\n@@ -0,0 +1 @@\n+x\n");
    let trial = Trial::with_patch(pool, NEW, "nothing", &patch).await;
    assert_eq!(trial.ends().await.report, RunResult::Failed);
}

#[sqlx::test]
async fn a_main_that_does_not_build_says_nothing_about_the_checks(pool: PgPool) {
    let trial = Trial::new(pool, NEW, "broken", "0").await;
    trial.breaks(None, "main does not build").await;
}

#[sqlx::test]
async fn a_product_that_is_gone_says_nothing_about_the_checks(pool: PgPool) {
    let trial = Trial::new(pool, NEW, "nothing", "0").await;
    let builds = Router::new().route("/code/{commit}", put(async || Json(BuildAnswer::Built)));
    trial
        .breaks(
            Some(builds),
            "the pod of the product did not answer a check",
        )
        .await;
}

/// `geo` keeps the last 2 minutes for itself.
async fn assert_late(pool: PgPool, on_stub: &str, seconds: i32) {
    let trial = Trial::new(pool.clone(), NEW, "nothing", on_stub).await;
    let end =
        "update run set expires_at = now() + make_interval(secs => $1) where job = 'try_checks'";
    sqlx::query(end)
        .bind(f64::from(seconds))
        .execute(&pool)
        .await
        .unwrap();
    trial.breaks(None, "the time of this run is over").await;
}

#[sqlx::test]
async fn a_trial_without_time_left_says_nothing_about_the_checks(pool: PgPool) {
    assert_late(pool, "0", 60).await;
}

#[sqlx::test]
async fn a_check_that_the_end_of_the_run_cuts_says_nothing(pool: PgPool) {
    assert_late(pool, "0; sleep 9", 125).await;
}
