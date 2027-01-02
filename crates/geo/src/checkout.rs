use std::{
    io,
    path::{Path, PathBuf},
    process::{ExitStatus, Stdio},
};

use api::{
    commits::{CommitHash, RepoCommit},
    runs,
};
use backon::Retryable as _;
use thiserror::Error;
use tokio::{io::AsyncReadExt as _, process::Command, try_join};
use uuid::Uuid;

use crate::{
    patience::PATIENCE,
    token::{Token, TokenError, TokenFile},
};

mod comparison;

pub(crate) use self::comparison::Comparison;

/// Every repo has it, see `git hash-object -t tree /dev/null`.
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

pub(crate) struct Checkout {
    folder: PathBuf,
    remote: String,
    token: TokenFile,
    branch: String,
    base: CommitHash,
}

#[derive(Debug, Error)]
pub enum Unfinished {
    #[error("the agent made no commit")]
    NoCommit,
    #[error("the agent left files that are not committed:\n\n```\n{0}\n```")]
    NotCommitted(String),
    #[error("the commit of the agent does not contain the one that it started from")]
    OtherHistory,
}

#[derive(Debug, Error)]
pub enum GitError {
    #[error("cannot run git")]
    Start(#[from] io::Error),
    #[error(transparent)]
    Token(#[from] TokenError),
    #[error("git {command} failed with {status}: {message}")]
    Failed {
        command: String,
        status: ExitStatus,
        message: String,
    },
    #[error("the change is too large to follow it")]
    Large,
}

impl GitError {
    /// git has one exit code for everything, so only its message tells a refusal of core.
    fn can_go_away(&self) -> bool {
        const REFUSALS: [&str; 8] = [
            runs::REFUSED,
            "The requested URL returned error: 4",
            // For 401 and 404 it has sentences of its own.
            "terminal prompts disabled",
            "' not found",
            // GitHub says these. Its other reasons can go away.
            "not our ref",
            "hook declined",
            "push declined",
            "refusing to allow",
        ];
        match self {
            Self::Start(_) | Self::Token(_) | Self::Large => false,
            Self::Failed { message, .. } => !REFUSALS.iter().any(|one| message.contains(one)),
        }
    }
}

impl Checkout {
    /// The agent starts at `start`. It can also read `to_read`, which contains that commit.
    pub(crate) async fn create(
        parent: &Path,
        address: &str,
        token: &TokenFile,
        run: Uuid,
        start: &RepoCommit,
        to_read: &CommitHash,
    ) -> Result<Self, GitError> {
        let checkout = Self::fetch(parent, address, token, run, start, to_read).await?;
        let base = checkout.base.0.as_str();
        checkout.git(&["reset", "--quiet", "--hard", base]).await?;
        Ok(checkout)
    }

    /// Checks out nothing, so both commits stay data.
    pub(crate) async fn fetch(
        parent: &Path,
        address: &str,
        token: &TokenFile,
        run: Uuid,
        start: &RepoCommit,
        to_read: &CommitHash,
    ) -> Result<Self, GitError> {
        let repo = &start.repo.0;
        let checkout = Self {
            folder: parent.join(repo),
            remote: format!("{address}/api/git/{repo}"),
            token: token.clone(),
            branch: runs::branch(run),
            base: start.commit.clone(),
        };
        git(
            parent,
            &[
                "init",
                "--quiet",
                "--initial-branch",
                &checkout.branch,
                repo,
            ],
        )
        .await?;
        checkout.git(&["config", "user.name", "Geonosis"]).await?;
        checkout
            .git(&["config", "user.email", "agent@geonosis.invalid"])
            .await?;
        checkout
            .git_with_core(&[
                "fetch",
                "--quiet",
                "--no-tags",
                &checkout.remote,
                &to_read.0,
            ])
            .await?;
        Ok(checkout)
    }

    pub(crate) fn folder(&self) -> &Path {
        &self.folder
    }

    async fn finished(&self) -> Result<Result<CommitHash, Unfinished>, GitError> {
        let status = ["status", "--porcelain"];
        let changed = self.git(&status).await?;
        // git also calls a file changed that has the bytes of its commit, but does not follow
        // its `.gitattributes`. Without attributes, it compares the bytes.
        let mut by_bytes = command(&self.folder, &status);
        by_bytes.env("GIT_ATTR_SOURCE", EMPTY_TREE);
        let changed_by_bytes = output(by_bytes, &status).await?;
        // A line is two letters, a space and the path, and the letters can differ here.
        let left: Vec<&str> = changed
            .lines()
            .filter(|line| {
                changed_by_bytes
                    .lines()
                    .any(|other| other.get(3..) == line.get(3..))
            })
            .collect();
        if !left.is_empty() {
            return Ok(Err(Unfinished::NotCommitted(left.join("\n"))));
        }
        let head = self.git(&["rev-parse", "HEAD"]).await?;
        if head == self.base.0 {
            return Ok(Err(Unfinished::NoCommit));
        }
        let not_contained = format!("^{head}");
        let missing = self
            .git(&["rev-list", "--max-count=1", &self.base.0, &not_contained])
            .await?;
        if missing.is_empty() {
            Ok(Ok(CommitHash(head)))
        } else {
            Ok(Err(Unfinished::OtherHistory))
        }
    }

    /// Pushes what the agent committed. A command of it can still be running, so only this commit
    /// counts from here on.
    pub(crate) async fn push(&self) -> Result<Result<CommitHash, Unfinished>, GitError> {
        let commit = match self.finished().await? {
            Ok(commit) => commit,
            unfinished => return Ok(unfinished),
        };
        let to = format!("{}:refs/heads/{}", commit.0, self.branch);
        // The checks of core decide about the commit, not a hook of the repo.
        self.git_with_core(&["push", "--quiet", "--no-verify", &self.remote, &to])
            .await?;
        Ok(Ok(commit))
    }

    async fn git(&self, arguments: &[&str]) -> Result<String, GitError> {
        git(&self.folder, arguments).await
    }

    async fn git_with_core(&self, arguments: &[&str]) -> Result<(), GitError> {
        let call = async || {
            let token = self.token.read().await?;
            let mut command = command(&self.folder, arguments);
            sign_in(&mut command, &self.remote, &token);
            output(command, arguments).await?;
            Ok(())
        };
        call.retry(PATIENCE).when(GitError::can_go_away).await
    }
}

pub(crate) async fn git(folder: &Path, arguments: &[&str]) -> Result<String, GitError> {
    output(command(folder, arguments), arguments).await
}

fn command(folder: &Path, arguments: &[&str]) -> Command {
    let mut command = Command::new("git");
    command
        .args(arguments)
        .current_dir(folder)
        .env("LC_ALL", "C")
        // With one of these, a commit can look like it contains another one.
        .env("GIT_GRAFT_FILE", "/dev/null")
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .stdin(Stdio::null())
        .kill_on_drop(true);
    command
}

/// In the environment of this one process, because everyone can read its arguments, and the
/// settings of the repo stay on the disk.
fn sign_in(command: &mut Command, remote: &str, token: &Token) {
    let settings = [
        (
            format!("http.{remote}.extraHeader"),
            format!("Authorization: Bearer {}", token.as_str()),
        ),
        ("http.followRedirects".to_owned(), "false".to_owned()),
        ("http.lowSpeedLimit".to_owned(), "1".to_owned()),
        ("http.lowSpeedTime".to_owned(), "60".to_owned()),
    ];
    command
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_CONFIG_COUNT", settings.len().to_string());
    for (number, (key, value)) in settings.into_iter().enumerate() {
        command
            .env(format!("GIT_CONFIG_KEY_{number}"), key)
            .env(format!("GIT_CONFIG_VALUE_{number}"), value);
    }
}

async fn output(command: Command, arguments: &[&str]) -> Result<String, GitError> {
    let bytes = bytes(command, arguments, u64::MAX).await?;
    Ok(String::from_utf8_lossy(&bytes).trim_end().to_owned())
}

/// Stops git when it prints more than `most` bytes.
async fn bytes(mut command: Command, arguments: &[&str], most: u64) -> Result<Vec<u8>, GitError> {
    let mut git = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let printed = git.stdout.take();
    let read = async {
        let mut bytes = Vec::new();
        if let Some(printed) = printed {
            let mut printed = printed.take(most);
            printed.read_to_end(&mut bytes).await?;
            if printed.limit() == 0 {
                return Err(GitError::Large);
            }
        }
        Ok(bytes)
    };
    let (bytes, output) = try_join!(read, async { Ok(git.wait_with_output().await?) })?;
    if output.status.success() {
        Ok(bytes)
    } else {
        Err(GitError::Failed {
            command: arguments.first().copied().unwrap_or_default().to_owned(),
            status: output.status,
            message: String::from_utf8_lossy(&output.stderr)
                .trim_end()
                .to_owned(),
        })
    }
}
