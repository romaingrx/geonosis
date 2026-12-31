use std::{
    io::{self, ErrorKind},
    process::{self, ExitStatus, Stdio},
    time::Duration,
};

use thiserror::Error;
use tokio::{
    io::{AsyncRead, AsyncReadExt as _, AsyncWriteExt as _},
    process::{ChildStdin, Command},
    time::timeout,
    try_join,
};

use super::{SIZE_LIMIT, one_more};

pub(super) struct Captured {
    pub(super) status: ExitStatus,
    pub(super) output: Vec<u8>,
    pub(super) errors: Vec<u8>,
}

#[derive(Debug, Error)]
pub(super) enum CaptureError {
    #[error("it cannot run: {0}")]
    Io(#[from] io::Error),
    #[error("it took too long")]
    TookTooLong,
    #[error("it printed too much")]
    TooLarge,
}

/// The child and every process that it started and that did not leave its group.
struct Group(Option<u32>);

impl Drop for Group {
    fn drop(&mut self) {
        if let Some(leader) = self.0 {
            // Nothing to stop is no problem, and the standard library kills no group.
            drop(
                process::Command::new("sh")
                    .args(["-c", "kill -KILL \"-$0\"", &leader.to_string()])
                    .stderr(Stdio::null())
                    .status(),
            );
        }
    }
}

/// Runs the command to its end and holds what it printed. Dropping the future stops it too.
pub(super) async fn capture(
    mut command: Command,
    input: &[u8],
    limit: Duration,
) -> Result<Captured, CaptureError> {
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    run(command, input, limit).await
}

/// Like `capture`, for a command that prints to a place of its own.
pub(super) async fn run(
    mut command: Command,
    input: &[u8],
    limit: Duration,
) -> Result<Captured, CaptureError> {
    let mut child = command.stdin(Stdio::piped()).process_group(0).spawn()?;
    let group = Group(child.id());
    let write = write(child.stdin.take(), input);
    let read = (read(child.stdout.take()), read(child.stderr.take()));
    let end = async {
        let status = child.wait().await?;
        // A process that is left would keep the output open.
        drop(group);
        Ok(status)
    };
    let work = async { try_join!(end, read.0, read.1, write) };
    let (status, output, errors, ()) = timeout(limit, work)
        .await
        .or(Err(CaptureError::TookTooLong))??;
    Ok(Captured {
        status,
        output,
        errors,
    })
}

async fn write(to: Option<ChildStdin>, input: &[u8]) -> Result<(), CaptureError> {
    let Some(mut to) = to else {
        return Ok(());
    };
    match to.write_all(input).await {
        // A program does not have to read its input.
        Err(error) if error.kind() == ErrorKind::BrokenPipe => Ok(()),
        written => Ok(written?),
    }
}

async fn read(from: Option<impl AsyncRead + Unpin>) -> Result<Vec<u8>, CaptureError> {
    let mut found = Vec::new();
    if let Some(from) = from {
        from.take(one_more(SIZE_LIMIT))
            .read_to_end(&mut found)
            .await?;
    }
    if found.len() > SIZE_LIMIT {
        return Err(CaptureError::TooLarge);
    }
    Ok(found)
}
