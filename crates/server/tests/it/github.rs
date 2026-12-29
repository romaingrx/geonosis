//! The code host on GitHub, against a stand-in with the real git.

#![expect(
    clippy::indexing_slicing,
    clippy::panic,
    reason = "helpers of these tests fail them"
)]

use std::{collections::BTreeMap, process::Command, sync::LazyLock};

use kernel::{
    commits::CommitHash,
    ids::{PersonId, RunId},
    products::ProductName,
    repos::{Change, Combination, Commits, Repo},
    runs::{Cause, Intent, Job, Landing, Moment, Outcome, Output, Place, Purpose, Run, Status},
    steps::Seen,
};
use serde_json::json;
use server::{
    github::{GitHub, GitHubError, Refusal},
    products::Product,
    reconciler::{CodeHost as _, OutsideError},
};
use uuid::Uuid;

use crate::{
    git_host::{GitHost, Trouble},
    work::repo,
};

static KEY: LazyLock<String> = LazyLock::new(|| {
    let made = Command::new("openssl")
        .args(["genrsa", "-traditional", "2048"])
        .output()
        .unwrap();
    String::from_utf8(made.stdout).unwrap()
});

fn site() -> Repo {
    Repo::parse("ada/poggle-site").unwrap()
}

fn checks() -> Repo {
    Repo::parse("ada/poggle-checks").unwrap()
}

/// Core with three repos on GitHub.
struct Try {
    host: GitHost,
    github: GitHub,
    product: Product,
}

type Files<'a> = &'a [(&'a str, &'a [u8])];

const START: Files<'_> = &[("a", b"one\n"), ("b", b"one\n")];

fn files(expected: Files<'_>) -> BTreeMap<String, Vec<u8>> {
    let owned = |(path, content): &(&str, &[u8])| ((*path).to_owned(), content.to_vec());
    expected.iter().map(owned).collect()
}

fn new_run() -> RunId {
    RunId::new(Uuid::new_v4().as_u128())
}

const fn run(id: RunId, job: Job) -> Run {
    Run {
        id,
        attempt: Some(1),
        job,
        place: Place::Core,
        status: Status::Asked,
        expires_at: Moment(0),
    }
}

impl Try {
    /// Every repo starts with one commit.
    async fn new() -> Self {
        let repos = [repo(), site(), checks()];
        let host = GitHost::new(&repos.each_ref()).await;
        for repo in &repos {
            let first = host.commit(repo, &[], "Start", START);
            host.set_main(repo, &first);
        }
        let github = GitHub::connect(&host.address, 42, &KEY, repos.into())
            .await
            .unwrap();
        let product = Product {
            name: ProductName::parse("poggle").unwrap(),
            owner: PersonId::new(1),
            repos: vec![repo(), site()],
            checks_repo: checks(),
            live_address: None,
        };
        Self {
            host,
            github,
            product,
        }
    }

    /// Core at work: it sends the run until it can be seen.
    async fn combine(&self, id: RunId, combination: &Combination, base: &Commits) -> Outcome {
        let job = Job::Combine {
            intent: Intent::Change,
            base: base.clone(),
        };
        self.until_finished(&run(id, job), async || {
            self.github
                .combine(&self.product, id, combination, base)
                .await
        })
        .await
    }

    async fn land(&self, id: RunId, landing: &Landing) -> Outcome {
        self.until_finished(&run(id, Job::Land(landing.clone())), async || {
            self.github.land(id, landing).await
        })
        .await
    }

    async fn until_finished(
        &self,
        run: &Run,
        send: impl AsyncFn() -> Result<(), OutsideError>,
    ) -> Outcome {
        for _ in 0..10_u8 {
            match self.github.look(run).await {
                Ok(Some(Seen::Finished(outcome))) => return outcome,
                Ok(Some(Seen::Running)) | Err(_) => {}
                // An error means that core tries again.
                Ok(None) => drop(send().await),
            }
        }
        panic!("the run never ended");
    }

    fn main(&self) -> CommitHash {
        self.host.main(&repo())
    }

    fn landing(&self, head: &CommitHash) -> Landing {
        Landing {
            purpose: Purpose::Change,
            repo: repo(),
            base: self.main(),
            head: head.clone(),
            proof: RunId::new(1),
        }
    }

    /// A change of one file in two commits, on a main that moved in another file since then.
    fn change_behind_main(&self) -> Change {
        let base = self.main();
        let host = &self.host;
        let half = host.commit(&repo(), &[&base], "Half", &[("a", b"1\n"), ("b", b"one\n")]);
        let built = host.commit(
            &repo(),
            &[&half],
            "Fold constants\n\nThey are folded early.",
            &[("a", b"two\n"), ("b", b"one\n")],
        );
        let moved = host.commit(
            &repo(),
            &[&base],
            "Other",
            &[("a", b"one\n"), ("b", b"2\n")],
        );
        host.set_main(&repo(), &moved);
        Change {
            base: Commits::from([(repo(), base)]),
            head: Commits::from([(repo(), built)]),
        }
    }
}

fn built(outcome: Outcome) -> Commits {
    let Outcome::Passed(Output::Built(commits)) = outcome else {
        panic!("it ended with {outcome:?}");
    };
    commits
}

fn refusal(error: &OutsideError) -> Refusal {
    let OutsideError::Failed(cause) = error else {
        panic!("{error}");
    };
    match cause.downcast_ref() {
        Some(GitHubError::Refused { refusal, .. }) => *refusal,
        _ => panic!("{error}"),
    }
}

#[tokio::test]
async fn a_change_becomes_one_commit_on_top_of_the_newest_main() {
    let work = Try::new().await;
    let change = work.change_behind_main();
    let base = work.host.mains(&[&repo()]);
    let head = built(
        work.combine(new_run(), &Combination::Add(change), &base)
            .await,
    );

    let head = &head[&repo()];
    let expected = files(&[("a", b"two\n"), ("b", b"2\n")]);
    assert_eq!(work.host.files(&repo(), head), expected);
    let format = ["show", "--no-patch", "--format=%P|%B", head.as_str()];
    assert_eq!(
        work.host.git(&repo(), &format),
        format!(
            "{}|Fold constants\n\nThey are folded early.",
            base[&repo()].as_str()
        )
    );
    assert_eq!(work.main(), base[&repo()], "nothing landed yet");
    let branches = work.host.git(&repo(), &["branch", "--format=%(refname)"]);
    assert_eq!(branches, "refs/heads/main", "no branch is left behind");
}

#[tokio::test]
async fn a_repo_without_a_change_keeps_its_commit() {
    let work = Try::new().await;
    let change = work.change_behind_main();
    let base = work.host.mains(&[&repo(), &site()]);
    let head = built(
        work.combine(new_run(), &Combination::Add(change), &base)
            .await,
    );
    assert_eq!(head[&site()], base[&site()]);
    assert_ne!(head[&repo()], base[&repo()]);
}

#[tokio::test]
async fn a_change_in_two_repos_gets_a_commit_in_each() {
    let work = Try::new().await;
    let mut change = work.change_behind_main();
    let before = work.host.main(&site());
    let there = work
        .host
        .commit(&site(), &[&before], "Page", &[("page", b"new\n")]);
    change.base.insert(site(), before.clone());
    change.head.insert(site(), there);
    let base = work.host.mains(&[&repo(), &site()]);
    let head = built(
        work.combine(new_run(), &Combination::Add(change), &base)
            .await,
    );
    let page = files(&[("page", b"new\n")]);
    assert_eq!(work.host.files(&site(), &head[&site()]), page);
    let code = files(&[("a", b"two\n"), ("b", b"2\n")]);
    assert_eq!(work.host.files(&repo(), &head[&repo()]), code);
}

#[tokio::test]
async fn taking_a_change_out_keeps_what_came_after_it() {
    let work = Try::new().await;
    let before = work.main();
    let host = &work.host;
    let landed = host.commit(
        &repo(),
        &[&before],
        "Fold constants",
        &[("a", b"two\n"), ("b", b"one\n"), ("new", b"x\n")],
    );
    let after = host.commit(
        &repo(),
        &[&landed],
        "Other",
        &[("a", b"two\n"), ("b", b"2\n"), ("new", b"x\n")],
    );
    host.set_main(&repo(), &after);
    let change = Change {
        base: Commits::from([(repo(), before)]),
        head: Commits::from([(repo(), landed.clone())]),
    };
    let base = host.mains(&[&repo()]);
    let head = built(
        work.combine(new_run(), &Combination::TakeOut(change), &base)
            .await,
    );
    let head = &head[&repo()];
    assert_eq!(
        host.files(&repo(), head),
        files(&[("a", b"one\n"), ("b", b"2\n")])
    );
    let message = host.git(
        &repo(),
        &["show", "--no-patch", "--format=%B", head.as_str()],
    );
    let expected = format!(
        "Revert \"Fold constants\"\n\nThis reverts commit {}.",
        landed.as_str()
    );
    assert_eq!(message, expected);
}

#[tokio::test]
async fn publishing_copies_only_the_files_of_that_commit() {
    let work = Try::new().await;
    let before = work.host.main(&checks());
    let bytes: Vec<u8> = (0..=255).collect();
    let written = work.host.commit(
        &checks(),
        &[&before],
        "Check the folding",
        &[
            ("a", b"one\n"),
            ("b", b"one\n"),
            ("checks/folds", b"true\n"),
            ("checks/raw", &bytes),
        ],
    );
    let base = work.host.mains(&[&repo(), &site()]);
    let head = built(
        work.combine(new_run(), &Combination::Publish(written), &base)
            .await,
    );
    let expected = files(&[
        ("a", b"one\n"),
        ("b", b"one\n"),
        ("checks/folds", b"true\n"),
        ("checks/raw", &bytes),
    ]);
    assert_eq!(work.host.files(&repo(), &head[&repo()]), expected);
    assert_eq!(head[&site()], base[&site()]);
}

#[tokio::test]
async fn a_change_that_does_not_fit_fails_for_good() {
    let work = Try::new().await;
    let change = work.change_behind_main();
    let other = work
        .host
        .commit(&repo(), &[&work.main()], "Same place", &[("a", b"3\n")]);
    work.host.set_main(&repo(), &other);
    let base = work.host.mains(&[&repo(), &site()]);
    let id = new_run();
    let combination = Combination::Add(change);
    assert_eq!(work.combine(id, &combination, &base).await, Outcome::Failed);

    work.host.set(Trouble::None);
    assert_eq!(work.combine(id, &combination, &base).await, Outcome::Failed);
    assert_eq!(work.host.calls(), 1, "it only looks");
}

#[tokio::test]
async fn main_gets_exactly_the_proven_commit_through_a_pull_request() {
    let work = Try::new().await;
    let head = work
        .host
        .commit(&repo(), &[&work.main()], "Fold\n\nMore", &[("a", b"2\n")]);
    let landing = work.landing(&head);
    let id = new_run();
    let look = run(id, Job::Land(landing.clone()));
    assert_eq!(work.github.look(&look).await.unwrap(), None);
    assert_eq!(work.main(), landing.base, "nobody sent it yet");

    let landed = Outcome::Passed(Output::Landed(head.clone()));
    assert_eq!(work.land(id, &landing).await, landed);
    assert_eq!(work.main(), head);
    let pulls = [("Fold".to_owned(), head.as_str().to_owned())];
    assert_eq!(work.host.pulls(), pulls);

    // Later commits on top change nothing about it, and neither does a second send.
    let later = work.host.commit(&repo(), &[&head], "Later", START);
    work.host.set_main(&repo(), &later);
    work.github.land(id, &landing).await.unwrap();
    assert_eq!(work.land(id, &landing).await, landed);
    assert_eq!(work.host.moves(), 1);
}

#[tokio::test]
async fn main_moves_only_from_the_commit_that_the_landing_names() {
    let work = Try::new().await;
    let between = work
        .host
        .commit(&repo(), &[&work.main()], "Between", &[("a", b"2\n")]);
    // It would still fit, because it was built on what main moves to.
    let head = work
        .host
        .commit(&repo(), &[&between], "Fold", &[("a", b"3\n")]);
    let landing = work.landing(&head);
    work.host.set(Trouble::Overtaken(between.clone()));
    let refused = Outcome::Broken(Cause::Refused);
    assert_eq!(work.land(new_run(), &landing).await, refused);
    assert_eq!(work.main(), between);

    work.host.set(Trouble::None);
    assert_eq!(work.main(), between);
    let id = new_run();
    work.github.land(id, &landing).await.unwrap();
    assert_eq!(work.land(id, &landing).await, refused);
    assert_eq!(work.host.moves(), 0);
}

#[tokio::test]
async fn a_landing_that_nobody_sent_is_unknown_when_main_moved() {
    let work = Try::new().await;
    let head = work
        .host
        .commit(&repo(), &[&work.main()], "Fold", &[("a", b"2\n")]);
    let landing = work.landing(&head);
    let other = work
        .host
        .commit(&repo(), &[&work.main()], "Other", &[("b", b"2\n")]);
    work.host.set_main(&repo(), &other);
    let look = run(new_run(), Job::Land(landing));
    assert_eq!(work.github.look(&look).await.unwrap(), None);
}

/// Each round loses one more call, until the work ends before the lost one.
async fn lose_each_call(trouble: fn(usize) -> Trouble) {
    let work = Try::new().await;
    for lost in 1..100 {
        let start = work.host.commit(&repo(), &[&work.main()], "Start", START);
        work.host.set_main(&repo(), &start);
        let change = Combination::Add(work.change_behind_main());
        let base = work.host.mains(&[&repo(), &site()]);
        work.host.set(trouble(lost));
        let head = built(work.combine(new_run(), &change, &base).await);
        let head = &head[&repo()];
        let landed = work.land(new_run(), &work.landing(head)).await;

        assert_eq!(landed, Outcome::Passed(Output::Landed(head.clone())));
        assert_eq!(work.main(), *head);
        assert_eq!(work.host.moves(), 1);
        assert_eq!(work.host.pulls().len(), 1);
        let expected = files(&[("a", b"two\n"), ("b", b"2\n")]);
        assert_eq!(work.host.files(&repo(), head), expected);
        if work.host.calls() < lost {
            assert!(lost > 15, "it lost only {lost} calls");
            return;
        }
    }
    panic!("the work never ended before the lost call");
}

#[tokio::test]
async fn a_call_that_never_arrives_changes_nothing() {
    lose_each_call(Trouble::Before).await;
}

#[tokio::test]
async fn a_lost_answer_changes_nothing() {
    lose_each_call(Trouble::After).await;
}

#[tokio::test]
async fn an_answer_that_says_nothing_is_an_error() {
    let work = Try::new().await;
    let head = work
        .host
        .commit(&repo(), &[&work.main()], "Fold", &[("a", b"2\n")]);
    let landing = work.landing(&head);
    let id = new_run();
    work.github.land(id, &landing).await.unwrap();
    let look = run(id, Job::Land(landing.clone()));
    for error in [
        json!({"message": "Something went wrong"}),
        json!({"type": "RATE_LIMITED", "message": "Too many requests"}),
    ] {
        work.host
            .set(Trouble::Move(json!({"data": null, "errors": [error]})));
        let answer = work.github.look(&look).await;
        assert!(answer.is_err(), "{answer:?}");
    }
    let rule = json!({"type": "UNPROCESSABLE", "message": "Repository rule violations found"});
    work.host
        .set(Trouble::Move(json!({"data": null, "errors": [rule]})));
    let refused = Seen::Finished(Outcome::Broken(Cause::Refused));
    assert_eq!(work.github.look(&look).await.unwrap(), Some(refused));
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn a_repo_out_of_reach_is_an_error_and_not_an_unknown_run() {
    let work = Try::new().await;
    let landing = work.landing(&work.main());
    let base = work.host.mains(&[&repo()]);
    work.host.set(Trouble::Hidden);
    let combine = Job::Combine {
        intent: Intent::Change,
        base,
    };
    for job in [combine, Job::Land(landing)] {
        let answer = work.github.look(&run(new_run(), job)).await;
        assert_eq!(refusal(&answer.unwrap_err()), Refusal::NotFound);
    }
    let main = work.github.main(&repo()).await;
    assert_eq!(refusal(&main.unwrap_err()), Refusal::NotFound);
    let unknown = Repo::parse("ada/unknown").unwrap();
    let error = work.github.main(&unknown).await.unwrap_err();
    assert_eq!(
        error.to_string(),
        "a call outside failed: core is not connected to ada/unknown"
    );
}

#[tokio::test]
async fn a_wrong_app_or_an_unknown_repo_is_an_error_at_the_start() {
    let host = GitHost::new(&[&repo()]).await;
    let connect = async |app, key, repo: Repo| {
        let connected = GitHub::connect(&host.address, app, key, [repo].into()).await;
        connected.map(drop)
    };
    connect(42, &KEY, repo()).await.unwrap();
    let wrong = connect(43, &KEY, repo()).await.unwrap_err();
    assert!(
        matches!(wrong, GitHubError::Refused { refusal, .. } if refusal == Refusal::Other(401))
    );
    let unknown = connect(42, &KEY, site()).await.unwrap_err();
    assert!(
        matches!(unknown, GitHubError::Refused { refusal, .. } if refusal == Refusal::NotFound)
    );
    let no_key = connect(42, "not a key", repo()).await.unwrap_err();
    assert!(matches!(no_key, GitHubError::Unanswered(_)));
}
