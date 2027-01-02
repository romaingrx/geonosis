use std::{collections::BTreeSet, io::ErrorKind, process::Stdio};

use api::runs::GATEWAY_TOKEN_FILE;
use serde::de::DeserializeOwned;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader},
    process::{ChildStdin, ChildStdout, Command},
    select,
    sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel},
    try_join,
};
use uuid::Uuid;

use super::{Event, HarnessError, Inbox, Message, OnEvent, Task};

pub(super) fn print_token() -> String {
    format!("cat \"${GATEWAY_TOKEN_FILE}\"")
}

/// How to talk with a program that reads its input while it works.
pub(super) trait Protocol: Send {
    type Line: DeserializeOwned + Send;

    /// The input for a prompt, with the id that the program repeats when the agent reads it.
    fn prompt(&self, id: Uuid, text: &str) -> String;

    fn read(&mut self, line: Self::Line, on_event: &mut OnEvent<'_>) -> Progress;
}

/// What a line says about the agent.
pub(super) enum Progress {
    AtWork,
    /// It read the prompt or the message with this id.
    Read(Uuid),
    /// It gave its answer, and works again when something comes.
    Answered,
    /// It cannot go on.
    Failed,
}

/// Lets a program work on the task: it reads the prompt and the messages, and writes one JSON
/// object on each line. Its input closes, and so it ends, once the agent answered and nobody
/// wrote anything more. Dropping the future ends it.
pub(super) async fn run(
    mut command: Command,
    task: &Task,
    protocol: &mut impl Protocol,
    inbox: &dyn Inbox,
    on_event: &mut OnEvent<'_>,
) -> Result<(), HarnessError> {
    let mut program = command
        .env(GATEWAY_TOKEN_FILE, task.model.gateway.token.path())
        .current_dir(&task.folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let (input, to_write) = unbounded_channel();
    let conversation = Conversation {
        input: Some(input),
        unread: BTreeSet::new(),
        protocol,
    };
    let output = program.stdout.take();
    try_join!(
        write(program.stdin.take(), to_write),
        conversation.hold(output, &task.prompt, inbox, on_event),
    )?;
    program.wait().await?;
    Ok(())
}

/// Beside the reading, because a program can want to get rid of its output before it reads on.
async fn write(
    input: Option<ChildStdin>,
    mut to_write: UnboundedReceiver<String>,
) -> Result<(), HarnessError> {
    let Some(mut input) = input else {
        return Ok(());
    };
    while let Some(text) = to_write.recv().await {
        match input.write_all(text.as_bytes()).await {
            // It ended before it read everything, and its output says why.
            Err(error) if error.kind() == ErrorKind::BrokenPipe => return Ok(()),
            written => written?,
        }
    }
    Ok(())
}

struct Conversation<'a, P> {
    /// None once it is closed.
    input: Option<UnboundedSender<String>>,
    /// Messages that the program has and the agent did not read yet.
    unread: BTreeSet<Uuid>,
    protocol: &'a mut P,
}

impl<P: Protocol> Conversation<'_, P> {
    async fn hold(
        mut self,
        output: Option<ChildStdout>,
        prompt: &str,
        inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<(), HarnessError> {
        let Some(output) = output else {
            return Ok(());
        };
        self.say(Uuid::new_v4(), prompt);
        let mut lines = BufReader::new(output).lines();
        let mut next = inbox.next();
        loop {
            let line = select! {
                line = lines.next_line() => line?,
                // One after the other, because a harness can join those that it has.
                message = &mut next, if self.input.is_some() && self.unread.is_empty() => {
                    self.give(&message);
                    next = inbox.next();
                    continue;
                }
            };
            let Some(line) = line else {
                return Ok(());
            };
            let progress = self.protocol.read(serde_json::from_str(&line)?, on_event);
            on_event(Event::Output);
            match progress {
                Progress::AtWork => {}
                Progress::Read(id) => {
                    if self.unread.remove(&id) {
                        on_event(Event::MessageRead { id });
                    }
                }
                // It works again for a message that it has and did not read yet.
                Progress::Answered if !self.unread.is_empty() => {}
                Progress::Answered => match inbox.last().await {
                    Some(message) => self.give(&message),
                    None => self.input = None,
                },
                Progress::Failed => self.input = None,
            }
        }
    }

    fn give(&mut self, message: &Message) {
        self.unread.insert(message.id);
        self.say(message.id, &message.prompt);
    }

    fn say(&self, id: Uuid, text: &str) {
        if let Some(input) = &self.input {
            // Nobody reads it only when the program ended, and its output says why.
            drop(input.send(self.protocol.prompt(id, text)));
        }
    }
}
