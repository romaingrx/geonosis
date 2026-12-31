use std::{env, io, path::Path, time::Duration};

use api::checks::{Answer, Question};
use thiserror::Error;
use tokio::process::Command;

use super::{
    capture::{CaptureError, Captured, capture},
    folder::{self, FolderError, OwnFolder},
};

#[derive(Debug, Error)]
enum RunError {
    #[error(transparent)]
    Io(#[from] io::Error),
    #[error(transparent)]
    Capture(#[from] CaptureError),
    #[error(transparent)]
    Folder(#[from] FolderError),
}

/// Runs the program once, in a new folder with the files of this question.
pub(super) async fn answer(
    program: &Path,
    question: &Question,
    parent: &Path,
    limit: Duration,
) -> Answer {
    match run(program, question, parent, limit).await {
        Ok(answer) => answer,
        Err(error) => Answer::Refused {
            reason: error.to_string(),
        },
    }
}

async fn run(
    program: &Path,
    question: &Question,
    parent: &Path,
    limit: Duration,
) -> Result<Answer, RunError> {
    let folder = OwnFolder::create(parent)?;
    folder::replace_files(
        folder.path(),
        &[],
        &question.files,
        folder::room_beside(&[&question.input])?,
    )?;
    let mut command = Command::new(program);
    command
        .args(&question.arguments)
        .current_dir(folder.path())
        .env_clear();
    if let Some(path) = env::var_os("PATH") {
        command.env("PATH", path);
    }
    let Captured {
        status,
        output,
        errors,
    } = match capture(command, &question.input, limit).await {
        Err(CaptureError::TookTooLong) => return Ok(Answer::TookTooLong),
        captured => captured?,
    };
    let Some(code) = status.code().and_then(|code| u8::try_from(code).ok()) else {
        return Ok(Answer::Crashed);
    };
    let room = folder::room_beside(&[&output, &errors])?;
    Ok(Answer::Exited {
        code,
        output,
        errors,
        files: folder::read(folder.path(), room)?,
    })
}
