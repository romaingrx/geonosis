use std::{fs, io};

use api::{
    changes::Covered,
    commits::{BuiltPart, CommitHash, RepoCommit},
    maps::MapDifference,
    repos::RepoName,
    runs::{HandIn, Job, REFUSED, RunResult, Work},
};
use async_trait::async_trait;
use axum::http::StatusCode;
use geo::{
    core::CoreError,
    harness::{Ending, Finished, Harness, HarnessError, Inbox, OnEvent, Session, Task},
    token::TokenFile,
    work::{WorkError, work},
};
use serde_json::{Value, json};

use crate::world::{RUN, World, forever, in_seconds, shell};

const COMMIT: &str = "echo 5 > folded; git add .; git commit --quiet --message folded";

/// A build without parts.
fn answered(summary: &str) -> Ending {
    Ending::Answered(json!({"summary": summary, "parts": []}).to_string())
}

struct Script {
    script: String,
    ending: Ending,
}

impl Script {
    fn new(script: &str) -> Self {
        Self {
            script: script.to_owned(),
            ending: answered("Folded them"),
        }
    }
}

#[async_trait]
impl Harness for Script {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        _inbox: &dyn Inbox,
        _on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        let schema = task.schema.to_string();
        assert!(!schema.contains("$ref"));
        let objects = schema.matches(r#""properties":"#).count();
        let closed = schema.matches(r#""additionalProperties":false"#).count();
        assert_eq!(objects, closed);
        shell(&task.folder, &self.script);
        Ok(Finished {
            ending: self.ending.clone(),
            model: Some("claude-answered".to_owned()),
            cost_micro_usd: Some(12),
        })
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

struct Stuck;

#[async_trait]
impl Harness for Stuck {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        _task: &Task,
        _inbox: &dyn Inbox,
        _on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        forever().await;
        Err(HarnessError::Broken("late".to_owned()))
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

/// Runs its script, and then stops for this reason.
struct BreaksOff {
    script: String,
    reason: String,
}

#[async_trait]
impl Harness for BreaksOff {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        _inbox: &dyn Inbox,
        _on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        shell(&task.folder, &self.script);
        Err(HarnessError::Broken(self.reason.clone()))
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

pub(crate) async fn do_run(world: &World, agent: &dyn Harness) -> Result<(), WorkError> {
    work(&world.settings, &[agent], &mut |_| {}).await
}

async fn run(world: &World, script: &str) -> HandIn {
    do_run(world, &Script::new(script)).await.unwrap();
    let [handed_in] = world.handed_in().try_into().unwrap();
    handed_in
}

/// The reason that core got.
fn told(world: &World) -> String {
    let [handed_in] = world.handed_in().try_into().unwrap();
    assert_eq!(handed_in.result, RunResult::BrokeOff);
    handed_in.summary
}

fn assert_nothing_left(world: &World) {
    assert_eq!(world.branches().lines().count(), 1, "only main");
}

async fn assert_failed(world: &World, script: &str, reason: &str) {
    let handed_in = run(world, script).await;
    assert_eq!(handed_in.result, RunResult::Failed);
    assert!(handed_in.summary.contains(reason), "{}", handed_in.summary);
    assert!(handed_in.summary.ends_with("Folded them"));
    assert_nothing_left(world);
}

#[tokio::test]
async fn a_build_starts_from_its_commit_and_hands_in_what_it_pushed() {
    let world = World::new("a_build").await;
    let handed_in = run(&world, &format!("git log --format=%s > ../log; {COMMIT}")).await;

    let log = fs::read_to_string(world.path("pod/ada/log")).unwrap();
    assert_eq!(log, "first\n");
    let RunResult::Built { code } = handed_in.result else {
        panic!("{:?}", handed_in.result);
    };
    let [
        BuiltPart {
            repo,
            commit,
            title: None,
        },
    ] = code.as_slice()
    else {
        panic!("{code:?}");
    };
    assert_eq!(*repo, RepoName("ada/poggle".to_owned()));
    let pushed = format!("refs/heads/runs/{RUN} {}", commit.0);
    assert!(world.branches().lines().any(|branch| branch == pushed));
    assert_ne!(commit.0, world.base);
    assert_eq!(handed_in.summary, "Folded them");
    assert_eq!(handed_in.model_answered.as_deref(), Some("claude-answered"));
    assert_eq!(handed_in.cost_micro_usd, Some(12));

    let calls = world.calls();
    let at = |call: &str| calls.iter().position(|one| one == call).unwrap();
    assert!(at("POST /api/git/ada/poggle/git-receive-pack") < at("POST /api/run/result"));
}

/// Names each of its two commits as a part.
struct TwoParts;

#[async_trait]
impl Harness for TwoParts {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        _inbox: &dyn Inbox,
        _on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        let part = |title: &str| {
            shell(&task.folder, &format!("echo {title} > folded; git add ."));
            shell(&task.folder, "git commit --quiet --message folded");
            json!({"title": title, "commit": shell(&task.folder, "git rev-parse HEAD")})
        };
        let answer = json!({"summary": "Folded them", "parts": [part("Parse"), part("Fold")]});
        Ok(Finished {
            ending: Ending::Answered(answer.to_string()),
            model: None,
            cost_micro_usd: None,
        })
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

#[tokio::test]
async fn a_build_hands_in_its_parts_in_their_order() {
    let world = World::new("two_parts").await;
    do_run(&world, &TwoParts).await.unwrap();
    let [handed_in] = world.handed_in().try_into().unwrap();
    let RunResult::Built { code } = handed_in.result else {
        panic!("{:?}", handed_in.result);
    };
    let titles: Vec<_> = code.iter().map(|part| part.title.as_deref()).collect();
    assert_eq!(titles, [Some("Parse"), Some("Fold")]);
    let pushed = format!("refs/heads/runs/{RUN} {}", code[1].commit.0);
    assert!(world.branches().lines().any(|branch| branch == pushed));
    let first = format!("git rev-parse {}^", pushed.rsplit(' ').next().unwrap());
    assert_eq!(
        shell(&world.path("core/ada/poggle"), &first),
        code[0].commit.0
    );
}

#[tokio::test]
async fn a_build_comes_again_until_core_is_done_with_it() {
    let world = World::new("unfinished").await;
    world.answer_results_with(&[StatusCode::ACCEPTED, StatusCode::ACCEPTED]);
    do_run(&world, &Script::new(COMMIT)).await.unwrap();
    let handed_in = world.handed_in();
    assert_eq!(handed_in.len(), 3);
    assert!(handed_in.iter().all(|one| *one == handed_in[0]));
}

#[tokio::test]
async fn a_build_that_core_refuses_fails_with_the_reason() {
    let world = World::new("refused_build").await;
    world.answer_results_with(&[StatusCode::BAD_REQUEST]);
    do_run(&world, &Script::new(COMMIT)).await.unwrap();
    let [built, failed] = world.handed_in().try_into().unwrap();
    assert!(matches!(built.result, RunResult::Built { .. }));
    assert_eq!(failed.result, RunResult::Failed);
    let summary = "Core refused this build: a part is wrong\n\nFolded them";
    assert_eq!(failed.summary, summary);
    assert_eq!(failed.cost_micro_usd, Some(12));
}

#[tokio::test]
async fn core_judges_a_build_without_a_commit() {
    let world = World::new("no_commit").await;
    let handed_in = run(&world, "true").await;
    let RunResult::Built { code } = handed_in.result else {
        panic!("{:?}", handed_in.result);
    };
    assert_eq!(code[0].commit.0, world.base);
}

#[tokio::test]
async fn a_build_that_leaves_files_fails() {
    let world = World::new("left_files").await;
    let script = format!("{COMMIT}; echo > forgotten");
    assert_failed(&world, &script, "?? forgotten").await;
}

#[tokio::test]
async fn a_build_on_another_history_fails() {
    let world = World::new("other_history").await;
    let script = format!("git checkout --quiet --orphan other; {COMMIT}");
    assert_failed(&world, &script, "does not contain").await;
}

#[tokio::test]
async fn a_replaced_commit_does_not_hide_another_history() {
    let world = World::new("replaced").await;
    let base = &world.base;
    let script =
        format!("git checkout --quiet --orphan other; {COMMIT}; git replace --graft HEAD {base}");
    assert_failed(&world, &script, "does not contain").await;
}

async fn world_with_a_bat(name: &str, attributes: &str, bytes: &str) -> World {
    let world = World::new(name).await;
    let base = shell(
        &world.path("core/ada/poggle"),
        &format!(
            r"attributes=$(echo '*.bat {attributes}' | git hash-object -w --stdin)
            bat=$(printf '{bytes}' | git hash-object -w --stdin)
            tree=$(printf '100644 blob %s\t.gitattributes\n100644 blob %s\ta.bat\n' $attributes $bat | git mktree)
            commit=$(git -c user.name=Ada -c user.email=ada@example.com commit-tree -m bat $tree)
            git update-ref refs/heads/main $commit
            echo $commit"
        ),
    );
    world.assign(|assignment| {
        for code in &mut assignment.code {
            code.commit = CommitHash(base.clone());
        }
    });
    world
}

/// git always calls `a.bat` changed there.
async fn world_against_its_attributes(name: &str) -> World {
    world_with_a_bat(name, "text", r"echo\r\n").await
}

const COMMIT_BESIDE_IT: &str = "touch a.bat; test -n \"$(git status --porcelain)\"
    echo 5 > folded; git add folded; git commit --quiet --message folded";

#[tokio::test]
async fn a_file_that_the_agent_did_not_change_does_not_count() {
    let world = world_against_its_attributes("not_changed").await;
    let handed_in = run(&world, COMMIT_BESIDE_IT).await;
    assert!(matches!(handed_in.result, RunResult::Built { .. }));
}

#[tokio::test]
async fn a_file_that_the_agent_changed_too_counts() {
    let world = world_against_its_attributes("changed_too").await;
    let script = format!("{COMMIT_BESIDE_IT}; echo >> a.bat");
    assert_failed(&world, &script, " M a.bat").await;
}

#[tokio::test]
async fn a_file_that_is_staged_and_not_committed_counts() {
    let world = world_with_a_bat("staged", "text eol=crlf", r"echo\n").await;
    // A time to come makes git read the file each time.
    let script = format!(
        "{COMMIT}; printf 'exit\\r\\n' > a.bat; touch -t 210001010000 a.bat; git add a.bat"
    );
    assert_failed(&world, &script, "M  a.bat").await;
}

#[tokio::test]
async fn an_agent_that_says_nothing_keeps_its_work() {
    let world = World::new("silent_agent").await;
    let agent = Script {
        // Core cannot save this character.
        ending: answered("\0"),
        ..Script::new(COMMIT)
    };
    do_run(&world, &agent).await.unwrap();
    let [handed_in] = world.handed_in().try_into().unwrap();
    assert!(matches!(handed_in.result, RunResult::Built { .. }));
    assert_eq!(handed_in.summary, "The agent ended without a message.");
}

#[tokio::test]
async fn a_refusal_of_the_model_is_handed_in_with_its_cost() {
    let world = World::new("refusal").await;
    let agent = Script {
        ending: Ending::Refused,
        ..Script::new(COMMIT)
    };
    do_run(&world, &agent).await.unwrap();
    let [handed_in] = world.handed_in().try_into().unwrap();
    assert_eq!(handed_in.result, RunResult::Refused);
    assert_eq!(handed_in.cost_micro_usd, Some(12));
    assert_nothing_left(&world);
}

async fn world_to_plan(name: &str) -> World {
    let world = World::new(name).await;
    world.assign(|assignment| assignment.job = Job::Plan);
    world
}

fn planner(answer: &Value) -> Script {
    Script {
        ending: Ending::Answered(answer.to_string()),
        ..Script::new(COMMIT)
    }
}

fn plan() -> Value {
    json!({
        "summary": "Folds them early",
        "criteria": [{"id": "folds", "revision": 2}],
        "repos": ["ada/poggle"],
        "map_change": [{"kind": "part_added", "part": "folder"}],
    })
}

#[tokio::test]
async fn a_planner_hands_in_its_answer_and_no_commit() {
    let world = world_to_plan("a_plan").await;
    do_run(&world, &planner(&plan())).await.unwrap();
    let [handed_in] = world.handed_in().try_into().unwrap();
    let planned = RunResult::Planned {
        covers: vec![Covered::Criterion {
            id: "folds".to_owned(),
            revision: 2,
        }],
        repos: vec![RepoName("ada/poggle".to_owned())],
        map_change: vec![MapDifference::PartAdded {
            part: "folder".to_owned(),
        }],
        blocked_by: Vec::new(),
    };
    assert_eq!(handed_in.result, planned);
    assert_eq!(handed_in.summary, "Folds them early");
    assert_nothing_left(&world);
}

#[tokio::test]
async fn an_answer_in_another_shape_breaks_the_run_off() {
    let mut with_a_goal = plan();
    with_a_goal["goal"] = json!(1);
    let mut without_repos = plan();
    without_repos.as_object_mut().unwrap().remove("repos");
    for (answer, cause) in [
        (json!("Folded them"), "invalid type"),
        (with_a_goal, "unknown field `goal`"),
        (without_repos, "missing field `repos`"),
    ] {
        let world = world_to_plan("another_shape").await;
        let result = do_run(&world, &planner(&answer)).await;
        assert!(matches!(result, Err(WorkError::Answer(_))), "{result:?}");
        let reason = told(&world);
        assert!(reason.starts_with("the agent gave no answer in the wanted shape\n"));
        assert!(reason.contains(&format!("because: {cause}")), "{reason}");
    }
}

#[tokio::test]
async fn a_harness_that_breaks_off_says_why_without_a_token() {
    let world = World::new("harness_broke_off").await;
    let agent = BreaksOff {
        script: "true".to_owned(),
        reason: "no credit for eyJ.eyJ.first-\0token, an older eyJ.eyJ.token-7 and eyJ.eyJ.gateway_token"
            .to_owned(),
    };
    let result = do_run(&world, &agent).await;
    assert!(matches!(result, Err(WorkError::Harness(_))), "{result:?}");
    let reason = "the harness broke off: no credit for [token], an older [token] and [token]";
    assert_eq!(told(&world), reason);
}

#[tokio::test]
async fn a_reason_that_core_refuses_stays_in_the_log() {
    let mut world = World::new("refused_reason").await;
    let copy = world.path("copy");
    fs::copy(world.path("token"), &copy).unwrap();
    world.settings.token = TokenFile::new(copy);
    let agent = BreaksOff {
        script: format!("echo second-token > {}", world.path("token").display()),
        reason: "no credit".to_owned(),
    };
    let Err(WorkError::Untold { reason, source }) = do_run(&world, &agent).await else {
        panic!("core took the reason");
    };
    assert_eq!(reason, "the harness broke off: no credit");
    assert!(matches!(source, CoreError::Refused { .. }), "{source:?}");
    assert_eq!(world.handed_in(), Vec::new());
}

#[tokio::test]
async fn an_author_of_checks_without_a_commit_breaks_off() {
    let world = World::new("no_checks").await;
    world.assign(|assignment| {
        assignment.job = Job::WriteChecks;
        assignment.checks = assignment.code.pop();
    });
    let answer = json!({
        "summary": "Tests it",
        "checks": [{"name": "folds", "proves": [], "kind": "guard"}],
    });
    let author = Script {
        ending: Ending::Answered(answer.to_string()),
        ..Script::new("true")
    };
    let result = do_run(&world, &author).await;
    assert!(
        matches!(result, Err(WorkError::Unfinished(_))),
        "{result:?}"
    );
    assert_eq!(told(&world), "the agent made no commit");
}

#[tokio::test]
async fn a_verdict_comes_only_from_the_blockers() {
    let finding = json!({"place": "a:1", "problem": "Wrong", "evidence": "Run it"});
    let review = async |name: &str, answer: Value| {
        let world = World::new(name).await;
        world.assign(|assignment| {
            assignment.job = Job::Review;
            assignment.change = assignment.code.clone();
        });
        let reviewer = Script {
            ending: Ending::Answered(answer.to_string()),
            ..Script::new("true")
        };
        let ended = do_run(&world, &reviewer).await;
        (ended, world.handed_in().pop())
    };
    let answer = |blockers: &[&Value]| json!({"summary": "Read it", "blockers": blockers, "minor": [finding]});

    let (_, passed) = review("review_passes", answer(&[])).await;
    let passed = passed.unwrap();
    assert_eq!(passed.result, RunResult::Passed);
    let minor = "Minor:\n\n- a:1: Wrong\n  How to see it: Run it\n\nRead it";
    assert_eq!(passed.summary, minor);
    let (_, failed) = review("review_fails", answer(&[&finding])).await;
    let failed = failed.unwrap();
    assert_eq!(failed.result, RunResult::Failed);
    assert!(failed.summary.starts_with("Blockers:\n\n- a:1: Wrong\n"));

    let mut contradiction = answer(&[&finding]);
    contradiction["verdict"] = json!("passed");
    let (ended, told) = review("review_contradicts", contradiction).await;
    assert!(matches!(ended, Err(WorkError::Answer(_))), "{ended:?}");
    assert_eq!(told.unwrap().result, RunResult::BrokeOff);
}

#[tokio::test]
async fn a_new_token_counts_from_the_next_call() {
    let world = World::new("new_token").await;
    let token = world.path("token").display().to_string();
    let handed_in = run(&world, &format!("{COMMIT}; echo second-token > {token}")).await;
    assert!(matches!(handed_in.result, RunResult::Built { .. }));
}

#[tokio::test]
async fn an_outage_of_core_only_takes_time() {
    let world = World::new("outage").await;
    world.go_silent_for(2);
    let handed_in = run(&world, COMMIT).await;
    assert!(matches!(handed_in.result, RunResult::Built { .. }));
}

#[tokio::test]
async fn an_outage_of_the_git_server_only_takes_time() {
    let world = World::new("git_outage").await;
    let agent = Outage(&world, Script::new(COMMIT));
    do_run(&world, &agent).await.unwrap();
    assert!(matches!(
        world.handed_in().as_slice(),
        [HandIn {
            result: RunResult::Built { .. },
            ..
        }]
    ));
}

struct Outage<'a>(&'a World, Script);

#[async_trait]
impl Harness for Outage<'_> {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        let finished = self.1.work(task, inbox, on_event).await;
        self.0.go_silent_for(2);
        finished
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

#[tokio::test]
async fn a_refusal_of_core_ends_the_work_at_once() {
    let mut world = World::new("refused_by_core").await;
    world.settings.token = TokenFile::new(world.path("gateway-token"));
    let result = do_run(&world, &Script::new(COMMIT)).await;
    let Err(WorkError::Core(CoreError::Refused { message, .. })) = result else {
        panic!("{result:?}");
    };
    assert_eq!(message, "this token is not the one of now");
    assert_eq!(world.calls().len(), 1);
}

#[tokio::test]
async fn a_refusal_of_the_git_server_ends_the_work_at_once() {
    let world = World::new("refused_push").await;
    let script = format!(
        "{COMMIT}
        hook={}
        printf '#!/bin/sh\\necho no room for eyJ.eyJ.first-token >&2\\nexit 1\\n' > $hook
        chmod +x $hook",
        world.path("core/ada/poggle/hooks/pre-receive").display()
    );
    let pushed = do_run(&world, &Script::new(&script)).await;
    assert!(matches!(pushed, Err(WorkError::Git(_))), "{pushed:?}");
    let is_push = |call: &String| call.ends_with("git-receive-pack");
    assert_eq!(world.calls().into_iter().filter(is_push).count(), 1);
    let reason = told(&world);
    assert!(reason.contains("no room for [token]"), "{reason}");

    let refusing = World::new("told_push").await;
    refusing.refuse_push(&format!("{REFUSED}GitHub answered 403"));
    let result = do_run(&refusing, &Script::new(COMMIT)).await;
    let Err(WorkError::Git(error)) = result else {
        panic!("{result:?}");
    };
    assert!(error.to_string().contains("GitHub answered 403"), "{error}");
    let is_question = |call: &String| call == "GET /api/git/ada/poggle/info/refs";
    let asked = refusing.calls().into_iter().filter(is_question).count();
    assert_eq!(asked, 2, "one fetch and one push");

    let other = World::new("refused_fetch").await;
    other.assign(|assignment| {
        for code in &mut assignment.code {
            code.repo = RepoName("ada/unknown".to_owned());
        }
    });
    let fetched = do_run(&other, &Script::new(COMMIT)).await;
    assert!(matches!(fetched, Err(WorkError::Git(_))), "{fetched:?}");
    let calls = other.calls().len();
    assert_eq!(calls, 3, "the assignment, one fetch and the reason");
}

#[tokio::test]
async fn a_push_goes_on_after_an_earlier_one_let_go_of_the_branch() {
    let world = World::new("overlapping_push").await;
    let repo = world.path("core/ada/poggle");
    let script = format!(
        "{COMMIT}
        hook={0}/hooks/pre-receive
        lock={0}/refs/heads/runs/{RUN}.lock
        mkdir -p {0}/refs/heads/runs
        touch $lock
        printf \"#!/bin/sh\\n[ -e {0}/seen ] && rm -f $lock\\ntouch {0}/seen\\n\" > $hook
        chmod +x $hook",
        repo.display()
    );
    let handed_in = run(&world, &script).await;
    assert!(
        matches!(handed_in.result, RunResult::Built { .. }),
        "{}",
        handed_in.summary
    );
}

#[tokio::test]
async fn an_agent_without_an_end_hands_in_nothing() {
    let world = World::new("stuck").await;
    world.assign(|assignment| {
        assignment.expires_at = in_seconds(2);
    });
    let result = do_run(&world, &Stuck).await;
    assert!(matches!(result, Err(WorkError::Late)), "{result:?}");
    assert_eq!(world.handed_in(), Vec::new());
}

#[tokio::test]
async fn what_geo_cannot_do_yet_starts_no_agent() {
    let world = World::new("cannot").await;
    let code = |name: &str| RepoCommit {
        repo: RepoName(name.to_owned()),
        commit: CommitHash(world.base.clone()),
    };
    let result = async || do_run(&world, &Script::new("exit 1")).await;

    world.assign(|assignment| assignment.job = Job::LiveCheck);
    assert!(matches!(result().await, Err(WorkError::OtherJob)));
    world.assign(|assignment| {
        assignment.job = Job::Build;
        assignment.code.push(code("ada/other"));
    });
    assert!(matches!(result().await, Err(WorkError::Repos(2))));
    world.assign(|assignment| {
        assignment.job = Job::Review;
        assignment.change = assignment.code.pop().into_iter().collect();
    });
    assert!(matches!(result().await, Err(WorkError::Repos(1))));
    world.assign(|assignment| {
        assignment.job = Job::Build;
        assignment.change = Vec::new();
        if let Work::Prompt { agent, .. } = &mut assignment.work {
            agent.harness = "other".to_owned();
        }
    });
    let other = result().await;
    assert!(matches!(other, Err(WorkError::UnknownHarness(name)) if name == "other"));
    let results = world.handed_in().into_iter().map(|one| one.result);
    assert_eq!(
        results.collect::<Vec<_>>(),
        [const { RunResult::BrokeOff }; 4]
    );
}
