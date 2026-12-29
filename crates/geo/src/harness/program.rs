use std::process::Stdio;

use api::runs::GATEWAY_TOKEN_FILE;
use async_trait::async_trait;
use serde::de::DeserializeOwned;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncRead, AsyncWriteExt as _, BufReader},
    process::Command,
    try_join,
};

use super::{Finished, Harness, HarnessError, ModelAccess, Task};

/// Prints the token for the gateway in a shell, for a harness that asks a command for it.
pub(super) fn print_token() -> String {
    format!("cat \"${GATEWAY_TOKEN_FILE}\"")
}

/// A harness that is a program: it reads the prompt, writes one JSON object on each line, and
/// ends with its work. Whatever implements this is a [`Harness`].
pub(super) trait Program: Send + Sync {
    /// The name in a profile.
    const NAME: &'static str;

    /// What it writes on one line.
    type Line: DeserializeOwned + Send;

    /// How to start it for this task.
    fn command(&self, task: &Task) -> Result<Command, HarnessError>;

    /// What all its lines say together.
    fn finished(lines: Vec<Self::Line>) -> Result<Finished, HarnessError>;
}

#[async_trait]
impl<P: Program> Harness for P {
    fn name(&self) -> &'static str {
        P::NAME
    }

    async fn work(&self, task: &Task) -> Result<Finished, HarnessError> {
        let mut command = self.command(task)?;
        if let ModelAccess::Gateway(gateway) = &task.model.access {
            command.env(GATEWAY_TOKEN_FILE, gateway.token.path());
        }
        let mut program = command
            .current_dir(&task.folder)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .kill_on_drop(true)
            .spawn()?;
        let input = program.stdin.take();
        let output = program.stdout.take();
        let ask = async {
            if let Some(mut input) = input {
                input.write_all(task.prompt.as_bytes()).await?;
            }
            Ok(())
        };
        let ((), lines) = try_join!(ask, async {
            match output {
                Some(output) => read(output).await,
                None => Ok(Vec::new()),
            }
        })?;
        program.wait().await?;
        P::finished(lines)
    }
}

async fn read<T: DeserializeOwned>(output: impl AsyncRead + Unpin) -> Result<Vec<T>, HarnessError> {
    let mut written = BufReader::new(output).lines();
    let mut lines = Vec::new();
    while let Some(line) = written.next_line().await? {
        lines.push(serde_json::from_str(&line)?);
    }
    Ok(lines)
}
