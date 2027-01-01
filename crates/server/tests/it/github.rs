//! The code host on GitHub, against a stand-in with the real git.

#![expect(
    clippy::indexing_slicing,
    clippy::panic,
    reason = "helpers of these tests fail them"
)]

use std::{collections::BTreeMap, sync::LazyLock};

use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Change, Commits, Difference, Edit, Part, Repo},
    runs::{Cause, Intent, Job, Landing, Moment, Outcome, Output, Place, Purpose, Run, Status},
    steps::Seen,
};
use serde_json::{Value, json};
use server::{
    github::{GitHub, GitHubError, Refusal},
    reconciler::{CodeHost as _, OutsideError, Progress},
};
use tokio::join;
use uuid::Uuid;

use crate::{
    git_host::{GitHost, Trouble, openssl},
    work::repo,
};

pub(crate) static KEY: LazyLock<String> = LazyLock::new(new_key);

fn new_key() -> String {
    String::from_utf8(openssl(&["genrsa", "2048"], b"").unwrap()).unwrap()
}

pub(crate) fn site() -> Repo {
    Repo::parse("ada/poggle-site").unwrap()
}

/// Core with two repos on GitHub.
struct GitHubTrial {
    host: GitHost,
    github: GitHub,
}

type Files<'a> = &'a [(&'a str, &'a [u8])];

const START: Files<'_> = &[("a", b"one\n"), ("b", b"one\n")];

fn files(expected: Files<'_>) -> BTreeMap<String, Vec<u8>> {
    let owned = |(path, content): &(&str, &[u8])| ((*path).to_owned(), content.to_vec());
    expected.iter().map(owned).collect()
}

/// The author keeps their commit, and the app makes it.
const BY_ADA: &str =
    "Ada <ada@example.com>, geonosis[bot] <8+geonosis[bot]@users.noreply.github.com>";

const EARLY: Moment = Moment(0);
/// The time limit of every run.
const LATE: Moment = Moment(1);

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
        expires_at: LATE,
        main: Commits::new(),
    }
}

impl GitHubTrial {
    /// Every repo starts with one commit.
    async fn new() -> Self {
        let repos = [repo(), site()];
        let host = GitHost::new(&repos.each_ref(), &KEY).await;
        for repo in &repos {
            let first = host.commit(repo, &[], "Start", START);
            host.set_main(repo, &first);
        }
        let github = GitHub::connect(&host.address, 42, &KEY, repos.into())
            .await
            .unwrap();
        Self { host, github }
    }

    /// Core at work: it sends the run until it can be seen.
    async fn combine(&self, id: RunId, edits: &[Edit], base: &Commits) -> Outcome {
        let job = Job::Combine {
            intent: Intent::Change,
            base: base.clone(),
        };
        self.until_finished(&run(id, job), async || {
            self.github.combine(id, edits, base).await
        })
        .await
    }

    async fn built(&self, edits: &[Edit], base: &Commits) -> Vec<Part> {
        let outcome = self.combine(new_run(), edits, base).await;
        let Outcome::Passed(Output::Built(parts)) = outcome else {
            panic!("it ended with {outcome:?}");
        };
        parts
    }

    /// Commits on top of each other, and not on main.
    fn commit_each(&self, start: &CommitHash, commits: &[(&str, Files<'_>)]) -> Vec<CommitHash> {
        let commit = |parent: &mut CommitHash, (message, files): &(&str, Files<'_>)| {
            *parent = self.host.commit(&repo(), &[parent], message, files);
            Some(parent.clone())
        };
        commits.iter().scan(start.clone(), commit).collect()
    }

    /// The parent, the subject and the files of a part.
    fn shown(&self, part: &Part) -> (String, String, BTreeMap<String, Vec<u8>>) {
        let show = |format| {
            let format = ["show", "--no-patch", format, part.commit.as_str()];
            self.host.git(&part.repo, &format)
        };
        let files = self.host.files(&part.repo, &part.commit);
        (show("--format=%P"), show("--format=%s"), files)
    }

    async fn land(&self, id: RunId, landing: &Landing) -> Outcome {
        self.until_finished(&run(id, Job::Land(landing.clone())), async || {
            self.github.start_landing(id, landing).await
        })
        .await
    }

    async fn look(&self, run: &Run, now: Moment) -> Result<Option<Seen>, OutsideError> {
        let progress = self.github.carry_on(run, now).await?;
        Ok(progress.map(|progress| progress.seen))
    }

    async fn until_finished(
        &self,
        run: &Run,
        send: impl AsyncFn() -> Result<(), OutsideError>,
    ) -> Outcome {
        for _ in 0..10_u8 {
            match self.look(run, EARLY).await {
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

    /// One commit on top of main, ready to land.
    fn ready_to_land(&self) -> Landing {
        let files: Files<'_> = &[("a", b"2\n")];
        let main = self.main();
        self.landing(&self.host.commit(&repo(), &[&main], "Fold\n\nMore", files))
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

    /// A change of one file in three commits, on a main that moved in another file since then.
    fn change_behind_main(&self) -> Change {
        let base = self.main();
        let host = &self.host;
        let half = host.commit(&repo(), &[&base], "Half", &[("a", b"1\n"), ("b", b"one\n")]);
        let more = host.commit(&repo(), &[&half], "More", &[("a", b"2\n"), ("b", b"one\n")]);
        let built = host.commit(
            &repo(),
            &[&more],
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
            parts: vec![part(repo(), &built)],
        }
    }
}

fn part(repo: Repo, commit: &CommitHash) -> Part {
    let commit = commit.clone();
    Part { repo, commit }
}

fn apply(change: &Change) -> Vec<Edit> {
    let differences = change.differences().into_iter();
    differences.map(Edit::Apply).collect()
}

fn revert(change: &Change) -> Vec<Edit> {
    let differences = change.differences().into_iter();
    differences.rev().map(Edit::Revert).collect()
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
    let work = GitHubTrial::new().await;
    let change = work.change_behind_main();
    let base = work.host.mains(&[&repo()]);
    let parts = work.built(&apply(&change), &base).await;
    assert_eq!(parts.len(), 1);

    let head = &parts[0].commit;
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
    assert_eq!(work.host.signatures(&repo(), head), BY_ADA);
    assert_eq!(work.main(), base[&repo()], "nothing landed yet");
    let branches = work.host.git(&repo(), &["branch", "--format=%(refname)"]);
    assert_eq!(branches, "refs/heads/main", "no branch is left behind");
}

#[tokio::test]
async fn a_change_in_two_repos_gets_a_commit_in_each() {
    let work = GitHubTrial::new().await;
    let mut change = work.change_behind_main();
    let before = work.host.main(&site());
    let there = work
        .host
        .commit(&site(), &[&before], "Page", &[("page", b"new\n")]);
    change.base.insert(site(), before.clone());
    change.parts.push(part(site(), &there));
    let base = work.host.mains(&[&repo(), &site()]);
    let parts = work.built(&apply(&change), &base).await;
    assert_eq!(parts.len(), 2);
    let page = files(&[("page", b"new\n")]);
    assert_eq!(work.host.files(&site(), &parts[1].commit), page);
    let code = files(&[("a", b"two\n"), ("b", b"2\n")]);
    assert_eq!(work.host.files(&repo(), &parts[0].commit), code);
}

#[tokio::test]
async fn each_part_of_one_repo_keeps_only_what_it_changed() {
    let work = GitHubTrial::new().await;
    let start = work.main();
    let built = work.commit_each(
        &start,
        &[
            ("First", &[("a", b"two\n"), ("b", b"one\n")]),
            (
                "Second",
                &[("a", b"one\n"), ("b", b"one\n"), ("c", b"new\n")],
            ),
        ],
    );
    let there = work.host.main(&site());
    let page = work.host.commit(&site(), &[&there], "Page", START);
    let change = Change {
        base: Commits::from([(repo(), start.clone()), (site(), there)]),
        parts: vec![
            part(repo(), &built[0]),
            part(site(), &page),
            part(repo(), &built[1]),
        ],
    };
    let moved: Files<'_> = &[("a", b"one\n"), ("b", b"2\n")];
    let others = work.commit_each(&start, &[("Other", moved)]);
    work.host.set_main(&repo(), &others[0]);

    let base = work.host.mains(&[&repo(), &site()]);
    let parts = work.built(&apply(&change), &base).await;
    let repos: Vec<_> = parts.iter().map(|part| part.repo.clone()).collect();
    assert_eq!(repos, [repo(), site(), repo()]);
    let first = (
        others[0].as_str().to_owned(),
        "First".to_owned(),
        files(&[("a", b"two\n"), ("b", b"2\n")]),
    );
    assert_eq!(work.shown(&parts[0]), first);
    // It takes back a line of the first part, which main never had.
    let second = (
        parts[0].commit.as_str().to_owned(),
        "Second".to_owned(),
        files(&[("a", b"one\n"), ("b", b"2\n"), ("c", b"new\n")]),
    );
    assert_eq!(work.shown(&parts[2]), second);
}

#[tokio::test]
async fn taking_parts_out_keeps_what_landed_between_them() {
    let work = GitHubTrial::new().await;
    let start = work.main();
    let landed = work.commit_each(
        &start,
        &[
            ("First", &[("a", b"two\n"), ("b", b"one\n")]),
            ("Other", &[("a", b"two\n"), ("b", b"2\n")]),
            ("Second", &[("a", b"3\n"), ("b", b"2\n")]),
            ("Later", &[("a", b"3\n"), ("b", b"2\n"), ("c", b"new\n")]),
        ],
    );
    work.host.set_main(&repo(), &landed[3]);
    let edit = |base: &CommitHash, head: &CommitHash| {
        Edit::Revert(Difference {
            repo: repo(),
            base: base.clone(),
            head: head.clone(),
        })
    };
    let edits = [edit(&landed[1], &landed[2]), edit(&start, &landed[0])];
    let base = work.host.mains(&[&repo()]);
    let parts = work.built(&edits, &base).await;

    let second = (
        landed[3].as_str().to_owned(),
        "Revert \"Second\"".to_owned(),
        files(&[("a", b"two\n"), ("b", b"2\n"), ("c", b"new\n")]),
    );
    assert_eq!(work.shown(&parts[0]), second);
    let first = (
        parts[0].commit.as_str().to_owned(),
        "Revert \"First\"".to_owned(),
        files(&[("a", b"one\n"), ("b", b"2\n"), ("c", b"new\n")]),
    );
    assert_eq!(work.shown(&parts[1]), first);
}

#[tokio::test]
async fn taking_a_change_out_keeps_what_came_after_it() {
    let work = GitHubTrial::new().await;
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
        parts: vec![part(repo(), &landed)],
    };
    let base = host.mains(&[&repo()]);
    let parts = work.built(&revert(&change), &base).await;
    let head = &parts[0].commit;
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
    assert_eq!(host.signatures(&repo(), head), BY_ADA);
}

#[tokio::test]
async fn a_change_that_does_not_fit_fails_for_good() {
    let work = GitHubTrial::new().await;
    let change = work.change_behind_main();
    let other = work
        .host
        .commit(&repo(), &[&work.main()], "Same place", &[("a", b"3\n")]);
    work.host.set_main(&repo(), &other);
    let base = work.host.mains(&[&repo(), &site()]);
    let id = new_run();
    let edits = apply(&change);
    assert_eq!(work.combine(id, &edits, &base).await, Outcome::Failed);

    work.host.set(Trouble::None);
    assert_eq!(work.combine(id, &edits, &base).await, Outcome::Failed);
    assert_eq!(work.host.calls(), 1, "it only looks");
}

#[tokio::test]
async fn main_gets_exactly_the_proven_commit_through_a_pull_request() {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let head = landing.head.clone();
    let id = new_run();
    let landing_run = run(id, Job::Land(landing.clone()));
    assert_eq!(work.look(&landing_run, EARLY).await.unwrap(), None);
    assert_eq!(work.main(), landing.base, "nobody sent it yet");

    let landed = Outcome::Passed(Output::Landed(head.clone()));
    assert_eq!(work.land(id, &landing).await, landed);
    assert_eq!(work.main(), head);
    let pulls = [("Fold".to_owned(), head.as_str().to_owned())];
    assert_eq!(work.host.pulls(), pulls);

    // Later commits on top change nothing about it, and neither does a second send.
    let later = work.host.commit(&repo(), &[&head], "Later", START);
    work.host.set_main(&repo(), &later);
    work.github.start_landing(id, &landing).await.unwrap();
    assert_eq!(work.land(id, &landing).await, landed);
    assert_eq!(work.host.moves(), 1);
}

#[tokio::test]
async fn a_landing_waits_for_the_rules_of_main_until_its_time_limit() {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let id = new_run();
    work.github.start_landing(id, &landing).await.unwrap();
    let landing_run = run(id, Job::Land(landing.clone()));
    let look = async |now| work.look(&landing_run, now).await.unwrap();
    work.host.set(Trouble::Blocked);
    assert_eq!(look(EARLY).await, Some(Seen::Running));
    let calls = work.host.calls();
    assert_eq!(look(EARLY).await, Some(Seen::Running));
    assert_eq!(work.host.calls(), calls + 4, "it only looks");
    assert_eq!(work.host.pulls().len(), 1);
    let refused = Seen::Finished(Outcome::Broken(Cause::Refused));
    assert_eq!(look(LATE).await, Some(refused));

    work.host.set(Trouble::None);
    let landed = Seen::Finished(Outcome::Passed(Output::Landed(landing.head)));
    assert_eq!(look(EARLY).await, Some(landed));
}

const NOW: &str = "2027-01-01T12:00:00Z";

/// A check run that main requires.
fn required(name: &str, conclusion: Option<&str>) -> Value {
    json!({"name": name, "conclusion": conclusion, "isRequired": true, "completedAt": NOW})
}

fn suite(runs: &[Value]) -> Value {
    json!({"checkRuns": {"nodes": runs}})
}

/// What core sees at its next look at a landing whose commit has these check suites.
async fn look_at_checks(suites: Value) -> Progress {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let id = new_run();
    work.github.start_landing(id, &landing).await.unwrap();
    let landing_run = Run {
        // Core asked for it 15 minutes earlier, a second before `NOW`.
        expires_at: Moment(1_798_805_699),
        ..run(id, Job::Land(landing.clone()))
    };
    work.host.set(Trouble::Checks(suites));
    work.look(&landing_run, EARLY).await.unwrap();
    let progress = work.github.carry_on(&landing_run, EARLY).await.unwrap();
    assert_eq!(work.main(), landing.base);
    progress.unwrap()
}

#[tokio::test]
async fn a_landing_fails_at_once_with_the_names_of_the_required_checks_that_failed() {
    let suites = json!([
        suite(&[
            required("te\u{202E}st\n", Some("FAILURE")),
            required("docs", Some("SUCCESS")),
            required("slow", None),
        ]),
        suite(&[
            required("lint", Some("TIMED_OUT")),
            required("build", Some("STARTUP_FAILURE"))
        ]),
    ]);
    let failed = Progress {
        seen: Seen::Finished(Outcome::Failed),
        summary: Some("build\nlint\ntest".to_owned()),
    };
    assert_eq!(look_at_checks(suites).await, failed);
}

#[tokio::test]
async fn a_failed_check_without_a_visible_name_still_ends_the_landing() {
    let suites = json!([suite(&[required("\u{200B}", Some("FAILURE"))])]);
    let failed = Seen::Finished(Outcome::Failed).into();
    assert_eq!(look_at_checks(suites).await, failed);
}

#[tokio::test]
async fn a_landing_waits_while_its_required_checks_can_still_pass() {
    let mut optional = required("optional", Some("FAILURE"));
    optional["isRequired"] = json!(false);
    let mut old = required("of an earlier landing", Some("FAILURE"));
    old["completedAt"] = json!("2027-01-01T11:59:58Z");
    let suites = json!([suite(&[
        optional,
        old,
        required("running", None),
        required("cancelled", Some("CANCELLED")),
        required("waits for a person", Some("ACTION_REQUIRED")),
    ])]);
    assert_eq!(look_at_checks(suites).await, Seen::Running.into());
}

#[tokio::test]
async fn core_does_not_connect_without_the_right_to_read_checks() {
    let host = GitHost::new(&[&repo()], &KEY).await;
    host.set(Trouble::NoChecksRight);
    let github = GitHub::connect(&host.address, 42, &KEY, [repo()].into()).await;
    assert_eq!(
        github.unwrap_err().to_string(),
        "the app cannot reach ada/poggle: the app needs the right `Checks: read`"
    );
}

#[tokio::test]
async fn two_servers_land_a_run_once() {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let head = landing.head.clone();
    let id = new_run();
    work.github.start_landing(id, &landing).await.unwrap();
    let landing_run = run(id, Job::Land(landing));
    let other = work.github.clone();
    let landed = Some(Seen::Finished(Outcome::Passed(Output::Landed(
        head.clone(),
    ))));
    let (one, two) = join!(
        work.github.carry_on(&landing_run, EARLY),
        other.carry_on(&landing_run, EARLY)
    );
    // One can fail when both create the same branch, and then core looks again.
    for seen in [one, two].into_iter().flatten() {
        assert_eq!(seen.map(|progress| progress.seen), landed);
    }
    assert_eq!(work.look(&landing_run, EARLY).await.unwrap(), landed);
    assert_eq!(work.main(), head);
    assert_eq!(work.host.moves(), 1);
}

#[tokio::test]
async fn two_servers_take_the_same_parts_out() {
    let work = GitHubTrial::new().await;
    let start = work.main();
    let landed = work.commit_each(
        &start,
        &[
            ("First", &[("a", b"x")]),
            ("Second", &[("a", b"x"), ("b", b"x")]),
            ("Third", &[("a", b"x"), ("b", b"x"), ("c", b"x")]),
        ],
    );
    work.host.set_main(&repo(), &landed[2]);
    let change = Change {
        base: Commits::from([(repo(), start)]),
        parts: landed.iter().map(|commit| part(repo(), commit)).collect(),
    };
    let edits = revert(&change);
    let base = work.host.mains(&[&repo()]);
    let id = new_run();
    let (one, two) = join!(
        work.combine(id, &edits, &base),
        work.combine(id, &edits, &base)
    );
    assert_eq!(one, two);
    let Outcome::Passed(Output::Built(parts)) = one else {
        panic!("it ended with {one:?}");
    };
    let left: Vec<_> = parts.iter().map(|part| work.shown(part).2).collect();
    let second = files(&[("a", b"x"), ("b", b"x")]);
    assert_eq!(left, [second, files(&[("a", b"x")]), files(START)]);
}

#[tokio::test]
async fn a_landing_that_another_server_finished_first_has_landed() {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let head = landing.head.clone();
    work.host.set(Trouble::Overtaken(head.clone()));
    let landed = Outcome::Passed(Output::Landed(head));
    assert_eq!(work.land(new_run(), &landing).await, landed);
    assert_eq!(work.host.moves(), 0);
}

#[tokio::test]
async fn main_moves_only_from_the_commit_that_the_landing_names() {
    let work = GitHubTrial::new().await;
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
    work.github.start_landing(id, &landing).await.unwrap();
    assert_eq!(work.land(id, &landing).await, refused);
    assert_eq!(work.host.moves(), 0);
}

#[tokio::test]
async fn a_landing_that_nobody_sent_is_unknown_when_main_moved() {
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let other = work
        .host
        .commit(&repo(), &[&work.main()], "Other", &[("b", b"2\n")]);
    work.host.set_main(&repo(), &other);
    let landing_run = run(new_run(), Job::Land(landing));
    assert_eq!(work.look(&landing_run, EARLY).await.unwrap(), None);
}

/// Each round loses one more call, until the work ends before the lost one.
async fn lose_each_call(trouble: fn(usize) -> Trouble) {
    let work = GitHubTrial::new().await;
    for lost in 1..100 {
        let start = work.host.commit(&repo(), &[&work.main()], "Start", START);
        work.host.set_main(&repo(), &start);
        let mut change = work.change_behind_main();
        let second: Files<'_> = &[("a", b"two\n"), ("b", b"one\n"), ("c", b"new\n")];
        let built = &change.parts[0].commit;
        let on_top = work.host.commit(&repo(), &[built], "Second", second);
        change.parts.push(part(repo(), &on_top));
        let base = work.host.mains(&[&repo(), &site()]);
        work.host.set(trouble(lost));
        let parts = work.built(&apply(&change), &base).await;
        for Part { commit, .. } in &parts {
            let landed = work.land(new_run(), &work.landing(commit)).await;
            assert_eq!(landed, Outcome::Passed(Output::Landed(commit.clone())));
            assert_eq!(work.main(), *commit);
        }

        assert_eq!(parts.len(), 2);
        assert_eq!(work.host.moves(), 2);
        assert_eq!(work.host.pulls().len(), 2);
        let expected = files(&[("a", b"two\n"), ("b", b"2\n"), ("c", b"new\n")]);
        assert_eq!(work.host.files(&repo(), &work.main()), expected);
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
    let work = GitHubTrial::new().await;
    let landing = work.ready_to_land();
    let id = new_run();
    work.github.start_landing(id, &landing).await.unwrap();
    let landing_run = run(id, Job::Land(landing.clone()));
    let failed = |error| json!({"data": null, "errors": [error]});
    for unclear in [
        json!({}),
        json!({"data": null}),
        failed(json!({"message": "Something went wrong"})),
        failed(json!({"type": "RATE_LIMIT", "message": "Too many requests"})),
        failed(json!({"type": "RATE_LIMITED", "message": "Too many requests"})),
    ] {
        work.host.set(Trouble::Move(unclear));
        let answer = work.github.carry_on(&landing_run, EARLY).await;
        assert!(answer.is_err(), "{answer:?}");
    }
    let refused = Some(Seen::Finished(Outcome::Broken(Cause::Refused)));
    for rule in ["UNPROCESSABLE", "BRANCH_PROTECTION_RULE_VIOLATION"] {
        let error = json!({"type": rule, "message": "Use a pull request"});
        work.host.set(Trouble::Move(failed(error)));
        let seen = work.look(&landing_run, LATE).await.unwrap();
        assert_eq!(seen, refused);
    }
    assert_eq!(work.main(), landing.base);
}

#[tokio::test]
async fn a_repo_out_of_reach_is_an_error_and_not_an_unknown_run() {
    let work = GitHubTrial::new().await;
    let landing = work.landing(&work.main());
    let base = work.host.mains(&[&repo()]);
    work.host.set(Trouble::Hidden);
    let combine = Job::Combine {
        intent: Intent::Change,
        base,
    };
    for job in [combine, Job::Land(landing)] {
        let answer = work.github.carry_on(&run(new_run(), job), EARLY).await;
        assert_eq!(refusal(&answer.unwrap_err()), Refusal::NotFound);
    }
    let main = work.github.main_commit(&repo()).await;
    assert_eq!(refusal(&main.unwrap_err()), Refusal::NotFound);
    let unknown = Repo::parse("ada/unknown").unwrap();
    let error = work.github.main_commit(&unknown).await.unwrap_err();
    assert_eq!(
        error.to_string(),
        "a call outside failed: core is not connected to ada/unknown"
    );
}

#[tokio::test]
async fn a_wrong_app_or_an_unknown_repo_is_an_error_at_the_start() {
    let host = GitHost::new(&[&repo()], &KEY).await;
    let connect = async |app, key, repo: Repo| {
        let connected = GitHub::connect(&host.address, app, key, [repo].into()).await;
        connected.map(drop)
    };
    connect(42, &KEY, repo()).await.unwrap();
    let other_key = new_key();
    for (app, key) in [(43, &*KEY), (42, &other_key)] {
        let wrong = connect(app, key, repo()).await.unwrap_err();
        let answer = "GitHub answered 401: ";
        assert!(wrong.to_string().starts_with(answer), "{wrong}");
    }
    let unknown = connect(42, &KEY, site()).await.unwrap_err();
    let answer = "the app cannot reach ada/poggle-site: GitHub answered 404: ";
    assert!(unknown.to_string().starts_with(answer), "{unknown}");
    let no_key = connect(42, "not a key", repo()).await.unwrap_err();
    assert!(matches!(no_key, GitHubError::Failed(_)));
}
