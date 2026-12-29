//! The code of a run, through the program `git`.

use std::{
    io,
    path::{Path, PathBuf},
    process::{ExitStatus, Stdio},
};

use api::commits::{CommitHash, RepoCommit};
use thiserror::Error;
use tokio::process::Command;
use uuid::Uuid;

use crate::{
    patience::patiently,
    token::{Token, TokenError, TokenFile},
};

pub(crate) struct Checkout {
    folder: PathBuf,
    remote: String,
    token: TokenFile,
    branch: String,
    base: CommitHash,
}

/// Why there is no commit to hand in.
#[derive(Debug, Error)]
pub(crate) enum Unfinished {
    #[error("the agent made no commit")]
    NoCommit,
    #[error("the agent left files that are not committed:\n{0}")]
    NotCommitted(String),
    #[error("the commit of the agent does not contain the one that it started from")]
    OtherHistory,
}

#[derive(Debug, Error)]
pub enum GitError {
    #[error("cannot run git: {0}")]
    Start(#[from] io::Error),
    #[error(transparent)]
    Token(#[from] TokenError),
    #[error("git {command} failed with {status}: {message}")]
    Failed {
        command: String,
        status: ExitStatus,
        message: String,
    },
}

impl GitError {
    /// git does not say whether core refused or did not answer.
    const fn can_go_away(&self) -> bool {
        matches!(self, Self::Failed { .. })
    }
}

impl Checkout {
    /// Gets the commit into a new folder below `parent`.
    pub(crate) async fn create(
        parent: &Path,
        address: &str,
        token: &TokenFile,
        run: Uuid,
        start: &RepoCommit,
    ) -> Result<Self, GitError> {
        let repo = &start.repo.0;
        let checkout = Self {
            folder: parent.join(repo),
            remote: format!("{address}/api/git/{repo}"),
            token: token.clone(),
            branch: format!("runs/{run}"),
            base: start.commit.clone(),
        };
        let base = checkout.base.0.as_str();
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
            .git_with_core(&["fetch", "--quiet", "--no-tags", &checkout.remote, base])
            .await?;
        checkout.git(&["reset", "--quiet", "--hard", base]).await?;
        Ok(checkout)
    }

    pub(crate) fn folder(&self) -> &Path {
        &self.folder
    }

    /// The commit that the agent left. A command of the agent can still be running, so only
    /// this commit counts from here on.
    pub(crate) async fn finished(&self) -> Result<Result<CommitHash, Unfinished>, GitError> {
        let left = self.git(&["status", "--porcelain"]).await?;
        if !left.is_empty() {
            return Ok(Err(Unfinished::NotCommitted(left)));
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

    pub(crate) async fn push(&self, commit: &CommitHash) -> Result<(), GitError> {
        let to = format!("{}:refs/heads/{}", commit.0, self.branch);
        // The checks of core decide about the commit, not a hook of the repo.
        self.git_with_core(&["push", "--quiet", "--no-verify", &self.remote, &to])
            .await
    }

    async fn git(&self, arguments: &[&str]) -> Result<String, GitError> {
        git(&self.folder, arguments).await
    }

    async fn git_with_core(&self, arguments: &[&str]) -> Result<(), GitError> {
        patiently(GitError::can_go_away, async || {
            let token = self.token.read().await?;
            let mut command = command(&self.folder, arguments);
            sign_in(&mut command, &token);
            output(command, arguments).await?;
            Ok(())
        })
        .await
    }
}

async fn git(folder: &Path, arguments: &[&str]) -> Result<String, GitError> {
    output(command(folder, arguments), arguments).await
}

fn command(folder: &Path, arguments: &[&str]) -> Command {
    let mut command = Command::new("git");
    command
        .args(arguments)
        .current_dir(folder)
        .stdin(Stdio::null())
        .kill_on_drop(true);
    command
}

/// In the environment of this one process, because everyone can read its arguments, and the
/// settings of the repo stay on the disk.
fn sign_in(command: &mut Command, token: &Token) {
    command.envs([
        ("GIT_TERMINAL_PROMPT", "0"),
        ("GIT_CONFIG_COUNT", "2"),
        ("GIT_CONFIG_KEY_0", "http.extraHeader"),
        ("GIT_CONFIG_KEY_1", "http.followRedirects"),
        ("GIT_CONFIG_VALUE_1", "false"),
    ]);
    let header = format!("Authorization: Bearer {}", token.as_str());
    command.env("GIT_CONFIG_VALUE_0", header);
}

async fn output(mut command: Command, arguments: &[&str]) -> Result<String, GitError> {
    let output = command.output().await?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout)
            .trim_end()
            .to_owned())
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
