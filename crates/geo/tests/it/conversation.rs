//! The conversation of an agent, on its way to core.

use std::{
    collections::BTreeMap,
    env,
    fs::{self, File},
    io::{self, Write as _},
    os::unix::fs::PermissionsExt as _,
    path::PathBuf,
    sync::atomic::{AtomicUsize, Ordering},
    time::{Duration, Instant},
};

use api::runs::{
    ADDRESS, ConversationPiece, GATEWAY, GATEWAY_TOKEN_FILE, RunResult, TOKEN_FILE, Work,
};
use async_trait::async_trait;
use geo::{
    harness::{Ending, Event, Finished, Harness, HarnessError, Inbox, OnEvent, Session, Task},
    work::{WorkError, work},
};
use serde_json::json;
use tokio::{
    process::Command,
    time::{sleep, timeout},
};

use crate::world::{Conversations, World, in_seconds, shell};

const MAIN: &str = "-pod/session.jsonl";
const LARGE: &str = "-pod/session/tool-results/toolu_1.txt";

/// What an agent does, one after the other.
enum Act {
    Write(&'static str, String),
    /// It tells of a line before it saves it, and core has it a second later.
    WriteLate(&'static str, &'static str),
    Cut(&'static str),
    UntilHeard(&'static str),
    OutageFor(usize),
    Sleep(Duration),
    BreakOff,
}

struct Agent<'a> {
    world: &'a World,
    acts: Vec<Act>,
    /// How often `geo` looked for files.
    looks: AtomicUsize,
}

impl<'a> Agent<'a> {
    const fn new(world: &'a World, acts: Vec<Act>) -> Self {
        Self {
            world,
            acts,
            looks: AtomicUsize::new(0),
        }
    }

    fn path(&self, file: &str) -> PathBuf {
        self.world.path("sessions").join(file)
    }

    fn write(&self, file: &str, text: &str) {
        let path = self.path(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut open = File::options()
            .create(true)
            .append(true)
            .open(path)
            .unwrap();
        open.write_all(text.as_bytes()).unwrap();
    }

    async fn run(&self) -> Result<(), WorkError> {
        work(&self.world.settings, &[self], &mut |_| {}).await
    }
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
                Act::Write(file, text) => {
                    self.write(file, text);
                    on_event(Event::Output);
                }
                Act::WriteLate(file, text) => {
                    on_event(Event::Output);
                    sleep(Duration::from_millis(700)).await;
                    self.write(file, text);
                    let saved = Instant::now();
                    until_heard(self.world, text).await;
                    assert!(saved.elapsed() < Duration::from_secs(1));
                }
                Act::Cut(file) => {
                    drop(File::create(self.path(file)).unwrap());
                    on_event(Event::Output);
                }
                Act::UntilHeard(text) => until_heard(self.world, text).await,
                Act::OutageFor(calls) => self.world.go_silent_for(*calls),
                Act::Sleep(time) => sleep(*time).await,
                Act::BreakOff => return Err(HarnessError::Broken("no credit".to_owned())),
            }
        }
        shell(&task.folder, "git commit --quiet --allow-empty -m empty");
        let answer = json!({"summary": "Folded them", "parts": []}).to_string();
        Ok(Finished {
            ending: Ending::Answered(answer),
            model: None,
            cost_micro_usd: None,
        })
    }

    async fn session(&self) -> io::Result<Session> {
        self.looks.fetch_add(1, Ordering::Relaxed);
        let files = [MAIN, LARGE].map(PathBuf::from).into_iter();
        Ok(Session {
            folder: self.world.path("sessions"),
            files: files
                .filter(|file| self.world.path("sessions").join(file).exists())
                .collect(),
        })
    }
}

/// New lines have to reach core within 10 seconds.
async fn until_heard(world: &World, text: &str) {
    let heard = async {
        while !files(world).values().any(|file| file.contains(text)) {
            sleep(Duration::from_millis(20)).await;
        }
    };
    timeout(Duration::from_secs(10), heard).await.unwrap();
}

/// Each file as its pieces make it.
fn files(world: &World) -> BTreeMap<String, String> {
    let mut files = BTreeMap::new();
    for piece in world.heard() {
        if let ConversationPiece::Text { file, text } = piece {
            let all: &mut String = files.entry(file.as_str().to_owned()).or_default();
            all.push_str(&text);
        }
    }
    files
}

fn is_complete(world: &World) -> bool {
    let heard = world.heard();
    let ends = heard.iter().filter(|one| **one == ConversationPiece::End);
    let ends = ends.count();
    assert!(ends == 0 || heard.last() == Some(&ConversationPiece::End));
    ends == 1
}

fn write(file: &'static str, text: &str) -> Act {
    Act::Write(file, text.to_owned())
}

#[tokio::test]
async fn core_hears_an_agent_while_it_works_and_then_the_rest() {
    let world = World::new("heard").await;
    // More than one part, and a line longer than a piece.
    let large = format!(
        "{}\n{}\u{1F600}",
        "a line\n".repeat(200_000),
        "x".repeat(300_000)
    );
    let agent = Agent::new(
        &world,
        vec![
            write(MAIN, "first\nhal"),
            Act::UntilHeard("first\n"),
            write(MAIN, "f\nsecond\n"),
            Act::Write(LARGE, large.clone()),
            Act::UntilHeard("second\n"),
            write(MAIN, "last, without an end"),
        ],
    );
    agent.run().await.unwrap();
    let whole = [
        (LARGE.to_owned(), large),
        (
            MAIN.to_owned(),
            "first\nhalf\nsecond\nlast, without an end".to_owned(),
        ),
    ];
    assert_eq!(files(&world), BTreeMap::from(whole));
    assert!(is_complete(&world));
    let calls = world.calls();
    assert_eq!(calls.last().unwrap(), "POST /api/run/result");
}

#[tokio::test]
async fn a_token_never_reaches_core() {
    let world = World::new("token_said").await;
    let agent = Agent::new(
        &world,
        vec![
            write(
                MAIN,
                "publicKeyJwk.kty.eyJ\n{\"text\":\"It is eyJ.eyJ.first-",
            ),
            Act::UntilHeard("publicKeyJwk.kty.eyJ"),
            write(
                MAIN,
                "token, fine\"}\n{\"result\":\"eyJ.eyJ.gateway_token\\n\"}\n",
            ),
            write(LARGE, "GEONOSIS=a.b-eyJ.eyJ.first-token\neyJ.eyJ\n\0\n"),
        ],
    );
    agent.run().await.unwrap();
    let files = files(&world);
    let main =
        "publicKeyJwk.kty.eyJ\n{\"text\":\"It is [token], fine\"}\n{\"result\":\"[token]\\n\"}\n";
    assert_eq!(files[MAIN], main);
    assert_eq!(files[LARGE], "GEONOSIS=a.b-[token]\neyJ.eyJ\n\u{FFFD}\n");
}

#[tokio::test]
async fn one_long_word_does_not_hold_up_the_work() {
    let world = World::new("long_word_said").await;
    let letters = "eyJ".repeat(1_000_000);
    let agent = Agent::new(&world, vec![write(LARGE, &letters)]);
    let start = Instant::now();
    agent.run().await.unwrap();
    assert!(start.elapsed() < Duration::from_secs(20));
    assert_eq!(files(&world)[LARGE], letters);
}

#[tokio::test]
async fn an_outage_of_core_loses_and_repeats_nothing() {
    let world = World::new("outage_said").await;
    let agent = Agent::new(
        &world,
        vec![
            write(MAIN, "first\n"),
            Act::UntilHeard("first"),
            Act::OutageFor(2),
            write(MAIN, "second\n"),
            Act::UntilHeard("second"),
            write(MAIN, "third\n"),
        ],
    );
    agent.run().await.unwrap();
    assert_eq!(files(&world)[MAIN], "first\nsecond\nthird\n");
    assert!(is_complete(&world));
}

#[tokio::test]
async fn an_agent_that_breaks_off_leaves_its_whole_conversation() {
    let world = World::new("broke_off_said").await;
    let agent = Agent::new(&world, vec![write(MAIN, "first\n"), Act::BreakOff]);
    agent.run().await.unwrap_err();
    assert_eq!(files(&world)[MAIN], "first\n");
    assert!(is_complete(&world));
    assert_eq!(world.handed_in()[0].result, RunResult::BrokeOff);
}

#[tokio::test]
async fn a_late_agent_leaves_what_core_heard() {
    let world = World::new("late_said").await;
    world.assign(|assignment| assignment.expires_at = in_seconds(5));
    let agent = Agent::new(
        &world,
        vec![write(MAIN, "first\n"), Act::Sleep(Duration::from_mins(1))],
    );
    let ended = agent.run().await;
    assert!(matches!(ended, Err(WorkError::Late)), "{ended:?}");
    assert_eq!(files(&world)[MAIN], "first\n");
    assert!(!is_complete(&world));
}

#[tokio::test]
async fn the_work_counts_when_core_takes_no_conversation() {
    for (name, like) in [
        ("refused_said", Conversations::Refused),
        ("unanswered_said", Conversations::NeverAnswered),
    ] {
        let world = World::new(name).await;
        world.treat_conversations(like);
        world.assign(|assignment| assignment.expires_at = in_seconds(8));
        let agent = Agent::new(&world, vec![write(MAIN, "first\n")]);
        agent.run().await.unwrap();
        let [handed_in] = world.handed_in().try_into().unwrap();
        assert!(
            matches!(handed_in.result, RunResult::Built { .. }),
            "{name}"
        );
        assert!(!is_complete(&world));
    }
}

#[tokio::test]
async fn a_file_that_gets_shorter_leaves_the_conversation_incomplete() {
    let world = World::new("shorter").await;
    let agent = Agent::new(
        &world,
        vec![
            write(MAIN, "first\n"),
            Act::UntilHeard("first"),
            Act::Cut(MAIN),
        ],
    );
    agent.run().await.unwrap();
    assert!(!is_complete(&world));
    assert_eq!(world.handed_in().len(), 1);
}

/// With the files of Claude Code, and a script in its place.
#[tokio::test]
async fn a_killed_pod_leaves_what_core_heard() {
    let world = World::new("killed").await;
    world.assign(|assignment| {
        if let Work::Prompt { agent, .. } = &mut assignment.work {
            "claude-code".clone_into(&mut agent.harness);
        }
    });
    let programs = world.path("programs");
    fs::create_dir(&programs).unwrap();
    let claude = programs.join("claude");
    let script = "#!/bin/sh
        mkdir -p \"$HOME\"; cd \"$HOME\"; mkdir -p .claude/projects/-pod/session/tool-results .claude/projects/-pod/memory
        cd .claude/projects/-pod
        echo remembered > memory/MEMORY.md; echo large > session/tool-results/toolu_1.txt
        echo first > session.jsonl; echo '{\"type\":\"new_kind\"}'; exec sleep 60";
    fs::write(&claude, script).unwrap();
    fs::set_permissions(&claude, fs::Permissions::from_mode(0o755)).unwrap();
    let path = format!("{}:{}", programs.display(), env::var("PATH").unwrap());
    let mut geo = Command::new(env!("CARGO_BIN_EXE_geo"))
        .arg("work")
        .current_dir(&world.settings.folder)
        .env("PATH", path)
        .env("HOME", world.path("home"))
        .env_remove("CLAUDE_CONFIG_DIR")
        .env(ADDRESS, &world.settings.address)
        .env(TOKEN_FILE, world.path("token"))
        .env(GATEWAY, "http://gateway")
        .env(GATEWAY_TOKEN_FILE, world.path("gateway-token"))
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    until_heard(&world, "first").await;
    until_heard(&world, "large").await;
    geo.kill().await.unwrap();
    let whole = [(LARGE, "large\n"), (MAIN, "first\n")];
    let whole = whole.map(|(file, text)| (file.to_owned(), text.to_owned()));
    assert_eq!(files(&world), BTreeMap::from(whole));
    assert!(!is_complete(&world));
}

#[tokio::test]
async fn a_line_that_comes_after_its_event_reaches_core() {
    let world = World::new("late_line").await;
    let acts = vec![Act::WriteLate(MAIN, "first\n")];
    Agent::new(&world, acts).run().await.unwrap();
    assert!(is_complete(&world));
}

#[tokio::test]
async fn nobody_reads_the_files_of_a_silent_agent() {
    let silence = || Act::Sleep(Duration::from_secs(7));
    for (acts, looks) in [
        (vec![silence()], 0),
        (vec![write(MAIN, "first\n"), silence()], 5),
    ] {
        let world = World::new(&format!("silent_{looks}")).await;
        let agent = Agent::new(&world, acts);
        agent.run().await.unwrap();
        // One more for the rest, when it ended.
        assert_eq!(agent.looks.into_inner(), looks + 1);
    }
}
