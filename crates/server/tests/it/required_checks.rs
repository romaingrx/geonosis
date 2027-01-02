//! Main has to require a check before a change without hidden checks lands on GitHub.

use std::collections::BTreeSet;

use kernel::{
    repos::Repo,
    runs::{Cause, Job, Landing, Outcome, Output, Run},
    steps::Seen,
};
use serde_json::{Value, json};
use server::reconciler::{CodeHost as _, Progress};

use crate::{
    git_host::Trouble,
    github::{EARLY, GitHubTrial, LATE, new_run, required, run, site, suite},
    work::repo,
};

fn rule(kind: &str, parameters: &Value) -> Value {
    json!({"type": kind, "parameters": parameters, "ruleset_id": 1})
}

/// The rules of main, and the older protection.
fn with_rules() -> [Value; 2] {
    let checks = json!({"required_status_checks": [{"context": "check"}]});
    let pull = rule(
        "pull_request",
        &json!({"allowed_merge_methods": ["squash"]}),
    );
    let rules = json!([
        {"type": "deletion", "ruleset_id": 1},
        pull,
        rule("required_status_checks", &checks),
    ]);
    [rules, Value::Null]
}

fn protected(level: &str, contexts: &[&str]) -> [Value; 2] {
    let checks = json!({"enforcement_level": level, "contexts": contexts});
    let protection = json!({"enabled": true, "required_status_checks": checks});
    [json!([]), protection]
}

fn guarded(work: &GitHubTrial, repos: &[Repo]) -> (Landing, Run) {
    let landing = Landing {
        checked_repos: repos.iter().cloned().collect::<BTreeSet<_>>(),
        ..work.ready_to_land()
    };
    let run = run(new_run(), Job::Land(landing.clone()));
    (landing, run)
}

/// What core sees once it sent the landing.
async fn sent(work: &GitHubTrial, landing: &Landing, run: &Run) -> Progress {
    work.github.start_landing(run.id, landing).await.unwrap();
    let progress = work.github.carry_on(run, EARLY).await.unwrap();
    progress.unwrap()
}

fn assert_refused(progress: &Progress, reason: &str) {
    let refused = Seen::Finished(Outcome::Broken(Cause::Refused));
    assert_eq!(progress.seen, refused);
    let summary = progress.summary.as_deref().unwrap_or_default();
    assert!(summary.contains(reason), "{summary}");
}

#[tokio::test]
async fn a_change_lands_when_main_requires_a_check() {
    for required in [
        with_rules(),
        protected("non_admins", &["check"]),
        protected("everyone", &["check"]),
    ] {
        let work = GitHubTrial::new().await;
        work.host.require(&repo(), required);
        let (landing, run) = guarded(&work, &[repo()]);
        let landed = Outcome::Passed(Output::Landed(landing.head.clone()));
        let progress = sent(&work, &landing, &run).await;
        assert_eq!(progress.seen, Seen::Finished(landed));
        assert_eq!(work.main(), landing.head);
    }
}

#[tokio::test]
async fn nothing_lands_on_a_main_that_requires_no_check() {
    let empty = json!({"required_status_checks": []});
    let no_checks = json!([rule("required_status_checks", &empty)]);
    for required in [
        [json!([]), Value::Null],
        [no_checks, Value::Null],
        protected("off", &["check"]),
        protected("everyone", &[]),
    ] {
        let work = GitHubTrial::new().await;
        work.host.require(&repo(), required);
        let (landing, run) = guarded(&work, &[repo()]);
        let progress = sent(&work, &landing, &run).await;
        assert_refused(&progress, "Main of `ada/poggle` requires no check");
        assert_eq!(work.main(), landing.base);
        assert_eq!(work.host.pulls(), [], "nobody sees a pull request");
    }
}

#[tokio::test]
async fn nothing_lands_while_another_repo_of_the_issue_requires_no_check() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let (landing, run) = guarded(&work, &[repo(), site()]);
    let progress = sent(&work, &landing, &run).await;
    assert_refused(&progress, "Main of `ada/poggle-site` requires no check");
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn nothing_lands_when_core_no_longer_knows_a_repo_of_the_issue() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let gone = Repo::parse("ada/gone").unwrap();
    let (landing, run) = guarded(&work, &[repo(), gone]);
    let progress = sent(&work, &landing, &run).await;
    assert_refused(&progress, "ada/gone");
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn a_rule_that_went_away_while_checks_ran_stops_the_landing() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let (landing, run) = guarded(&work, &[repo()]);
    work.host.set(Trouble::Blocked);
    let progress = sent(&work, &landing, &run).await;
    assert_eq!(progress.seen, Seen::Running);
    // The pull request stays open.
    work.host.allow_moves();
    work.host.require(&repo(), [json!([]), Value::Null]);
    let later = work.github.carry_on(&run, EARLY).await.unwrap();
    assert_refused(&later.unwrap(), "requires no check");
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn nothing_lands_when_github_does_not_say_what_main_requires() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let (landing, run) = guarded(&work, &[repo()]);
    work.host.set(Trouble::HiddenRules);
    let progress = sent(&work, &landing, &run).await;
    assert_refused(&progress, "GitHub does not say if main of `ada/poggle`");
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn a_landing_whose_checks_fail_ends() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let (landing, landing_run) = guarded(&work, &[repo()]);
    let failed = json!([suite(&[required("check", Some("FAILURE"))])]);
    work.host.set(Trouble::Checks(failed));
    sent(&work, &landing, &landing_run).await;
    let progress = work.github.carry_on(&landing_run, EARLY).await.unwrap();
    let progress = progress.unwrap();
    assert_eq!(progress.seen, Seen::Finished(Outcome::Failed));
    assert_eq!(progress.summary.as_deref(), Some("check"));
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn a_landing_whose_checks_are_late_ends() {
    let work = GitHubTrial::new().await;
    work.host.require(&repo(), with_rules());
    let (landing, landing_run) = guarded(&work, &[repo()]);
    work.host.set(Trouble::Blocked);
    sent(&work, &landing, &landing_run).await;
    let late = work.github.carry_on(&landing_run, LATE).await.unwrap();
    assert_refused(
        &late.unwrap(),
        "A check that main requires did not finish, or another rule of main stops it.",
    );
    assert_eq!(work.main(), landing.base);
}
