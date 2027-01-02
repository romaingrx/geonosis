//! The code of a build, on its way to core while the agent changes it.

use std::{collections::BTreeMap, fs, io, time::Duration};

use api::{
    code::{ChangedFile, CodePiece, FileChange},
    runs::{Job, RunResult},
};
use async_trait::async_trait;
use geo::{
    harness::{Ending, Event, Finished, Harness, HarnessError, Inbox, OnEvent, Session, Task},
    work::work,
};
use serde_json::json;
use tokio::time::{sleep, timeout};

use crate::world::{Conversations, World, in_seconds, shell};

/// What the main branch has.
const START: &str = "printf 'a\\nb\\nc\\n' > kept
    printf '1\\n2\\n3\\n4\\n5\\n' > moved
    echo gone > gone
    printf 'x\\r\\n' > windows
    echo ignored/ > .gitignore
    git add . && git commit --quiet -m start
    echo '* text' > .gitattributes && git add .gitattributes && git commit --quiet -m attributes";

enum Act {
    Run(&'static str),
    /// The same, but the harness says nothing of it.
    RunSilently(&'static str),
    /// Until core has exactly these changed files.
    UntilSeen(&'static [&'static str]),
    Sleep(Duration),
}

struct Agent<'a> {
    world: &'a World,
    acts: Vec<Act>,
}

#[async_trait]
impl Harness for Agent<'_> {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        _inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        for act in &self.acts {
            match act {
                Act::Run(script) => {
                    shell(&task.folder, script);
                    on_event(Event::Output);
                }
                Act::RunSilently(script) => drop(shell(&task.folder, script)),
                Act::UntilSeen(paths) => {
                    let seen = async {
                        while !files(self.world).keys().eq(*paths) {
                            sleep(Duration::from_millis(20)).await;
                        }
                    };
                    let seen = timeout(Duration::from_secs(10), seen).await;
                    assert!(seen.is_ok(), "{paths:?}: {:?}", files(self.world));
                }
                Act::Sleep(time) => sleep(*time).await,
            }
        }
        let answer = json!({"summary": "Folded them", "parts": []}).to_string();
        Ok(Finished {
            ending: Ending::Answered(answer),
            model: None,
            cost_micro_usd: None,
        })
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

/// Each file as its newest piece says.
fn files(world: &World) -> BTreeMap<String, ChangedFile> {
    let mut files = BTreeMap::new();
    for piece in world.code() {
        match piece {
            CodePiece::Changed { file, .. } => drop(files.insert(file.path.clone(), file)),
            CodePiece::Restored { path, .. } => drop(files.remove(&path)),
            CodePiece::End => {}
        }
    }
    files
}

async fn run(name: &str, acts: Vec<Act>) -> World {
    let world = World::new(name).await;
    world.start_from(START);
    do_run(&world, acts).await;
    world
}

async fn do_run(world: &World, acts: Vec<Act>) {
    let agent = Agent { world, acts };
    work(&world.settings, &[&agent], &mut |_| {}).await.unwrap();
}

const COMMIT: Act = Act::Run("git add . && git commit --quiet --allow-empty -m done");

#[tokio::test]
async fn core_sees_what_a_command_changes_before_a_commit() {
    let world = run(
        "code_seen",
        vec![
            Act::Run(
                "echo d >> kept; mv moved 'to \"ü\".txt'; rm gone; echo new > new
                echo no > ignored-not; mkdir ignored; echo no > ignored/secret",
            ),
            Act::UntilSeen(&["gone", "ignored-not", "kept", "new", "to \"ü\".txt"]),
            COMMIT,
        ],
    )
    .await;
    let files = files(&world);
    let kept = ChangedFile {
        path: "kept".to_owned(),
        change: FileChange::Modified,
        added: 1,
        removed: 0,
        patch: Some("@@ -1,3 +1,4 @@\n a\n b\n c\n+d".to_owned()),
    };
    assert_eq!(files["kept"], kept);
    assert_eq!(files["gone"].change, FileChange::Removed);
    assert_eq!(files["new"].change, FileChange::Added);
    let from = "moved".to_owned();
    assert_eq!(files["to \"ü\".txt"].change, FileChange::Renamed { from });
    assert_eq!(files["to \"ü\".txt"].patch, None);
    let code = world.code();
    assert_eq!(code.last(), Some(&CodePiece::End));
    let text = serde_json::to_string(&code).unwrap();
    assert!(
        !text.contains("secret") && !text.contains("windows"),
        "{text}"
    );
}

#[tokio::test]
async fn a_change_that_is_taken_back_disappears() {
    let world = run(
        "code_restored",
        vec![
            Act::Run("echo d >> kept; echo new > new"),
            Act::UntilSeen(&["kept", "new"]),
            Act::Run("git checkout --quiet kept; echo new >> .gitignore"),
            Act::UntilSeen(&[".gitignore"]),
            COMMIT,
        ],
    )
    .await;
    assert!(files(&world).keys().eq([".gitignore"]));
}

#[tokio::test]
async fn the_git_of_the_agent_stays_as_it_is() {
    let world = run(
        "code_git",
        vec![
            Act::Run("echo d >> kept; git add kept; echo e >> kept; echo new > new"),
            Act::Run("find .git -type f -exec sha1sum {} + | sort > ../../before"),
            Act::UntilSeen(&["kept", "new"]),
            Act::Run("find .git -type f -exec sha1sum {} + | sort > ../../after"),
            COMMIT,
        ],
    )
    .await;
    let read = |name: &str| fs::read_to_string(world.settings.folder.join(name)).unwrap();
    assert_ne!(read("before"), "");
    assert_eq!(read("before"), read("after"));
}

#[tokio::test]
async fn the_settings_of_the_agent_change_nothing() {
    let world = run(
        "code_settings",
        vec![
            Act::Run(
                "git config color.ui always; git config diff.noprefix true
                git config diff.external false; git config diff.context 0
                git config core.safecrlf true; git config core.hooksPath hooks
                mkdir -p hooks; printf '#!/bin/sh\ntouch ../../hooked\n' > hooks/post-index-change
                chmod +x hooks/post-index-change; echo d >> kept",
            ),
            Act::UntilSeen(&["hooks/post-index-change", "kept"]),
            Act::Run("test ! -e ../../hooked; git config core.safecrlf false"),
            COMMIT,
        ],
    )
    .await;
    let patch = files(&world)["kept"].patch.clone();
    assert_eq!(patch.unwrap(), "@@ -1,3 +1,4 @@\n a\n b\n c\n+d");
}

#[tokio::test]
async fn a_file_without_readable_lines_is_named() {
    let world = run(
        "code_large",
        vec![
            Act::Run(
                "printf '\\0\\1' > binary; seq 100000 > long; seq 300000 > huge
                rm gone; ln -s kept gone; printf 'a\\n' > late
                head -c 9000 /dev/zero | tr '\\0' x >> late; printf '\\0\\n' >> late",
            ),
            Act::UntilSeen(&["binary", "gone", "huge", "late", "long"]),
            COMMIT,
        ],
    )
    .await;
    let files = files(&world);
    for path in ["binary", "gone", "huge", "long"] {
        assert_eq!(files[path].patch, None, "{path}");
    }
    assert_eq!(files["long"].added, 100_000);
    assert!(files["late"].patch.as_ref().unwrap().ends_with("x\u{FFFD}"));
}

#[tokio::test]
async fn a_token_in_a_file_never_reaches_core() {
    let world = run(
        "code_token",
        vec![
            Act::Run("echo eyJ.eyJ.first-token > env"),
            Act::UntilSeen(&["env"]),
            COMMIT,
        ],
    )
    .await;
    let patch = files(&world)["env"].patch.clone();
    assert_eq!(patch.unwrap(), "@@ -0,0 +1 @@\n+[token]");
}

#[tokio::test]
async fn a_repo_in_the_repo_hides_nothing_else() {
    run(
        "code_nested",
        vec![
            Act::Run("git init --quiet nested; echo q > nested/q; echo d >> kept"),
            Act::UntilSeen(&["kept"]),
            Act::Run("rm -r nested"),
            COMMIT,
        ],
    )
    .await;
}

#[tokio::test]
async fn a_quiet_agent_gives_a_sign_of_life() {
    let world = run(
        "code_quiet",
        vec![Act::Sleep(Duration::from_secs(10)), COMMIT],
    )
    .await;
    assert_eq!(world.code(), [CodePiece::End]);
    assert_eq!(world.code_parts(), 3);
}

#[tokio::test]
async fn a_git_that_fails_once_does_not_end_it() {
    let world = run(
        "code_git_fails",
        vec![
            Act::Run("mv .git hidden; echo d >> kept"),
            Act::Sleep(Duration::from_secs(5)),
            Act::Run("mv hidden .git"),
            Act::UntilSeen(&["kept"]),
            COMMIT,
        ],
    )
    .await;
    assert_eq!(world.code().last(), Some(&CodePiece::End));
}

#[tokio::test]
async fn a_change_that_is_too_large_comes_back_once_it_is_ignored() {
    let world = run(
        "code_too_large",
        vec![
            Act::Run("echo d >> kept"),
            Act::UntilSeen(&["kept"]),
            Act::Run("mkdir many; for i in $(seq 2100); do echo $i > many/$i; done"),
            Act::Sleep(Duration::from_secs(5)),
            Act::UntilSeen(&["kept"]),
            Act::Run("rm -r many; mkdir big; seq 120000 > big/1; for i in $(seq 2 30); do cp big/1 big/$i; done"),
            Act::Sleep(Duration::from_secs(5)),
            Act::UntilSeen(&["kept"]),
            Act::Run("echo big >> .gitignore"),
            Act::UntilSeen(&[".gitignore", "kept"]),
            COMMIT,
        ],
    )
    .await;
    assert_eq!(world.code().last(), Some(&CodePiece::End));
}

#[tokio::test]
async fn a_change_of_the_same_size_right_after_the_start_is_seen() {
    run(
        "code_same_size",
        vec![
            Act::Run(
                "git config core.trustctime false; touch -r kept ../../at; touch -r kept ../../.live-code/start; printf 'a\\nb\\nX\\n' > kept; touch -r ../../at kept",
            ),
            Act::UntilSeen(&["kept"]),
            COMMIT,
        ],
    )
    .await;
}

#[tokio::test]
async fn the_build_counts_when_core_takes_no_code() {
    for (name, like) in [
        ("code_refused", Conversations::Refused),
        ("code_unanswered", Conversations::NeverAnswered),
    ] {
        let world = World::new(name).await;
        world.treat_conversations(like);
        world.assign(|assignment| assignment.expires_at = in_seconds(12));
        do_run(&world, vec![Act::Run("echo d > new"), COMMIT]).await;
        let [handed_in] = world.handed_in().try_into().unwrap();
        assert!(
            matches!(handed_in.result, RunResult::Built { .. }),
            "{name}"
        );
        assert_eq!(world.code(), []);
    }
}

#[tokio::test]
async fn only_a_build_sends_its_code() {
    for (name, job) in [
        ("code_of_plan", Job::Plan),
        ("code_of_checks", Job::WriteChecks),
        ("code_of_review", Job::Review),
    ] {
        let world = World::new(name).await;
        world.assign(|assignment| {
            assignment.job = job;
            if job == Job::WriteChecks {
                assignment.checks = assignment.code.pop();
            } else if job == Job::Review {
                assignment.change = assignment.code.clone();
            }
        });
        let agent = Agent {
            world: &world,
            acts: vec![
                Act::Run("echo hidden > check"),
                Act::Sleep(Duration::from_secs(3)),
            ],
        };
        // The answer fits a build only.
        drop(work(&world.settings, &[&agent], &mut |_| {}).await);
        assert_eq!(world.code_parts(), 0, "{job:?}");
        assert_ne!(shell(&world.settings.folder, "find . -name check"), "");
    }
}

#[tokio::test]
async fn a_change_without_an_event_is_seen() {
    run(
        "code_silent",
        vec![
            Act::Sleep(Duration::from_secs(1)),
            Act::RunSilently("echo d >> kept"),
            Act::UntilSeen(&["kept"]),
            COMMIT,
        ],
    )
    .await;
}
