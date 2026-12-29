use std::{io::ErrorKind, process::Stdio};

use api::runs::GATEWAY_TOKEN_FILE;
use serde::de::DeserializeOwned;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader},
    process::{ChildStdin, ChildStdout, Command},
    try_join,
};

use super::{HarnessError, ModelAccess, Task};

/// Prints the token for the gateway in a shell, for a harness that asks a command for it.
pub(super) fn print_token() -> String {
    format!("cat \"${GATEWAY_TOKEN_FILE}\"")
}

/// Lets a program work on the task: it reads the prompt, writes one JSON object on each line,
/// and ends. Dropping the future ends it.
pub(super) async fn run<L: DeserializeOwned>(
    mut command: Command,
    task: &Task,
) -> Result<Vec<L>, HarnessError> {
    if let ModelAccess::Gateway(gateway) = &task.model.access {
        command.env(GATEWAY_TOKEN_FILE, gateway.token.path());
    }
    let mut program = command
        .current_dir(&task.folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let ask = ask(program.stdin.take(), &task.prompt);
    let ((), lines) = try_join!(ask, read(program.stdout.take()))?;
    program.wait().await?;
    Ok(lines)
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

async fn read<L: DeserializeOwned>(output: Option<ChildStdout>) -> Result<Vec<L>, HarnessError> {
    let Some(output) = output else {
        return Ok(Vec::new());
    };
    let mut written = BufReader::new(output).lines();
    let mut lines = Vec::new();
    while let Some(line) = written.next_line().await? {
        lines.push(serde_json::from_str(&line)?);
    }
    Ok(lines)
}
