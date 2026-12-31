use std::{io::ErrorKind, process::Stdio};

use api::runs::GATEWAY_TOKEN_FILE;
use serde::de::DeserializeOwned;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader},
    process::{ChildStdin, ChildStdout, Command},
    try_join,
};

use super::{HarnessError, Task};

pub(super) fn print_token() -> String {
    format!("cat \"${GATEWAY_TOKEN_FILE}\"")
}

/// Lets a program work on the task: it reads the prompt, writes one JSON object on each line,
/// and ends. Dropping the future ends it.
pub(super) async fn run<L: DeserializeOwned>(
    mut command: Command,
    task: &Task,
    on_line: impl FnMut(L),
) -> Result<(), HarnessError> {
    let mut program = command
        .env(GATEWAY_TOKEN_FILE, task.model.gateway.token.path())
        .current_dir(&task.folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let ask = ask(program.stdin.take(), &task.prompt);
    try_join!(ask, read(program.stdout.take(), on_line))?;
    program.wait().await?;
    Ok(())
}

async fn ask(input: Option<ChildStdin>, prompt: &str) -> Result<(), HarnessError> {
    let Some(mut input) = input else {
        return Ok(());
    };
    match input.write_all(prompt.as_bytes()).await {
        // It ended before it read everything, and its output says why.
        Err(error) if error.kind() == ErrorKind::BrokenPipe => Ok(()),
        written => Ok(written?),
    }
}

async fn read<L: DeserializeOwned>(
    output: Option<ChildStdout>,
    mut on_line: impl FnMut(L),
) -> Result<(), HarnessError> {
    let Some(output) = output else {
        return Ok(());
    };
    let mut written = BufReader::new(output).lines();
    while let Some(line) = written.next_line().await? {
        on_line(serde_json::from_str(&line)?);
    }
    Ok(())
}
