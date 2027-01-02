//! What people write to an agent, on its way from core.

use std::{io, time::Duration};

use async_trait::async_trait;
use geo::{
    harness::{
        Ending, Event, Finished, Harness, HarnessError, Inbox, Message, OnEvent, Session, Task,
    },
    work::work,
};
use serde_json::json;
use tokio::{sync::Mutex, time::timeout};

use crate::world::{World, in_seconds, shell};

/// What happens while the agent works.
#[derive(Clone, Copy)]
enum Act {
    /// A person writes the message with this number.
    Write(u128),
    /// Core restarts while the agent waits, and a person writes these.
    RestartSoon(&'static [u128]),
    WaitInVain(Duration),
    OutageFor(usize),
    /// The agent waits for a message and reads it.
    Read,
    /// The agent gives its answer.
    Answer,
    BreakOff,
}

struct Agent<'a> {
    world: &'a World,
    acts: Vec<Act>,
    got: Mutex<Vec<Message>>,
}

impl<'a> Agent<'a> {
    fn new(world: &'a World, acts: &[Act]) -> Self {
        Self {
            world,
            acts: acts.to_vec(),
            got: Mutex::default(),
        }
    }

    async fn run(&self) -> bool {
        let worked = async { work(&self.world.settings, &[self], &mut |_| {}).await };
        let worked = timeout(Duration::from_secs(25), worked).await;
        worked.unwrap().is_ok()
    }

    async fn read(&self, message: Message, on_event: &mut OnEvent<'_>) {
        on_event(Event::MessageRead { id: message.id });
        self.got.lock().await.push(message);
    }

    async fn numbers(&self) -> Vec<u128> {
        let got = self.got.lock().await;
        got.iter().map(|message| message.id.as_u128()).collect()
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
        inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        for act in &self.acts {
            match act {
                Act::Write(number) => self.world.write(*number),
                Act::RestartSoon(messages) => self.world.restart_soon(messages),
                Act::WaitInVain(time) => drop(timeout(*time, inbox.next()).await.unwrap_err()),
                Act::OutageFor(calls) => self.world.go_silent_for(*calls),
                Act::Read => self.read(inbox.next().await, on_event).await,
                Act::Answer => {
                    while let Some(message) = inbox.last().await {
                        self.read(message, on_event).await;
                    }
                }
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
        Ok(Session::default())
    }
}

#[tokio::test]
async fn the_agent_gets_each_message_once_and_in_order() {
    let world = World::new("messages").await;
    let acts = [
        Act::Write(9),
        Act::Write(3),
        Act::Read,
        Act::Read,
        Act::Write(5),
        Act::Answer,
    ];
    let agent = Agent::new(&world, &acts);
    assert!(agent.run().await);
    assert_eq!(agent.numbers().await, [9, 3, 5]);
    assert_eq!(agent.got.lock().await[0].prompt, "Message 9");
    assert_eq!(world.unread(), [0; 0]);
}

/// Each number of calls cuts the connection at another step: before the messages, after them, or
/// when the agent read one.
#[tokio::test]
async fn a_cut_connection_loses_and_repeats_nothing() {
    for calls in 1..=3 {
        let world = World::new(&format!("messages_cut_{calls}")).await;
        let acts = [
            Act::Write(1),
            Act::OutageFor(calls),
            Act::Read,
            Act::Write(2),
            Act::OutageFor(calls),
            Act::Answer,
        ];
        let agent = Agent::new(&world, &acts);
        assert!(agent.run().await);
        assert_eq!(agent.numbers().await, [1, 2], "{calls}");
        assert_eq!(world.unread(), [0; 0], "{calls}");
    }
}

#[tokio::test]
async fn the_answer_does_not_wait_long_for_what_core_was_not_told() {
    let world = World::new("messages_deaf").await;
    world.assign(|assignment| assignment.expires_at = in_seconds(8));
    world.go_deaf();
    let agent = Agent::new(&world, &[Act::Write(1), Act::Read]);
    assert!(agent.run().await);
    assert_eq!(world.unread(), [1]);
}

#[tokio::test]
async fn what_the_agent_did_not_read_stays_unread() {
    let world = World::new("messages_unread").await;
    let acts = [Act::Write(1), Act::Read, Act::Write(2), Act::BreakOff];
    let agent = Agent::new(&world, &acts);
    assert!(!agent.run().await);
    assert_eq!(world.unread(), [2]);
}

#[tokio::test]
async fn a_restart_of_core_while_geo_waits_loses_and_repeats_nothing() {
    let world = World::new("messages_restart").await;
    let acts = [Act::RestartSoon(&[1, 2]), Act::Read, Act::Read, Act::Answer];
    let agent = Agent::new(&world, &acts);
    assert!(agent.run().await);
    assert_eq!(agent.numbers().await, [1, 2]);
    assert_eq!(world.unread(), [0; 0]);
}

#[tokio::test]
async fn geo_asks_again_only_after_core_waited() {
    for (is_old, calls) in [(false, 1), (true, 3)] {
        let world = World::new(&format!("messages_quiet_{is_old}")).await;
        if is_old {
            world.grow_old();
        }
        let agent = Agent::new(&world, &[Act::WaitInVain(Duration::from_secs(5))]);
        assert!(agent.run().await);
        let asked = world.calls();
        let asked = asked.iter().filter(|call| *call == "GET /api/run/messages");
        assert_eq!(asked.count(), calls, "{is_old}");
    }
}
