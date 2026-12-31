use std::{
    fs::{self, File},
    io::{self, Read as _, Seek as _, SeekFrom},
    path::{Path, PathBuf},
};

use api::commits::CommitHash;
use thiserror::Error;
use tokio::process::Command;

use super::{SENT, Settings, capture, folder::OwnFolder};
use crate::checkout::{GitError, git};

/// A person or an agent reads the end of what a failed build printed.
const ERRORS_LIMIT: u64 = 64 << 10;

/// The product, built from one commit.
pub(super) struct Code {
    program: PathBuf,
    /// The program can need the files beside it.
    _folder: OwnFolder,
}

#[derive(Debug, Error)]
pub(super) enum CodeError {
    #[error("cannot keep the code: {0}")]
    Io(#[from] io::Error),
    #[error("cannot read the code: {0}")]
    Git(#[from] GitError),
    #[error("{0}")]
    NotBuilt(String),
}

impl Code {
    pub(super) async fn build(
        settings: &Settings,
        commit: &CommitHash,
        bundle: &[u8],
    ) -> Result<Self, CodeError> {
        let folder = OwnFolder::create(&settings.folder)?;
        let path = folder.path();
        git(path, &["init", "--quiet"]).await?;
        let file = path.join(".git/sent.bundle");
        fs::write(&file, bundle)?;
        git(path, &["fetch", "--quiet", ".git/sent.bundle", SENT]).await?;
        fs::remove_file(&file)?;
        // A commit can hold a name that no disk takes.
        match git(path, &["checkout", "--quiet", "--detach", &commit.0]).await {
            Err(GitError::Failed { message, .. }) => return Err(CodeError::NotBuilt(message)),
            done => done?,
        };

        // Open from the start, because the build can put something else at its place.
        let log = File::options()
            .read(true)
            .append(true)
            .create_new(true)
            .open(path.join(".git/build.log"))?;
        let mut shell = Command::new("sh");
        shell
            .args(["-c", &settings.build])
            .current_dir(path)
            .stdout(log.try_clone()?)
            .stderr(log.try_clone()?);
        let failed = match capture::run(shell, &[], settings.build_limit).await {
            Ok(built) if built.status.success() => None,
            Ok(built) => Some(built.status.to_string()),
            Err(error) => Some(error.to_string()),
        };
        if let Some(why) = failed {
            let errors = format!("{}the build failed: {why}", end_of(log)?);
            return Err(CodeError::NotBuilt(errors));
        }
        let program = path.join(settings.program.as_str());
        if !program.is_file() {
            return Err(CodeError::NotBuilt(
                "the build left no program at its place".to_owned(),
            ));
        }
        Ok(Self {
            program,
            _folder: folder,
        })
    }

    pub(super) fn program(&self) -> &Path {
        &self.program
    }
}

fn end_of(mut log: File) -> io::Result<String> {
    let start = log.metadata()?.len().saturating_sub(ERRORS_LIMIT);
    log.seek(SeekFrom::Start(start))?;
    let mut end = Vec::new();
    log.take(ERRORS_LIMIT).read_to_end(&mut end)?;
    Ok(String::from_utf8_lossy(&end).into_owned())
}
