use crate::{
    commits::CommitHash,
    repos::{Commits, Repo},
    runs::{Job, Run},
};

/// The code that a pod starts from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start<'a> {
    /// Main at the time of asking, which core saves with the run.
    Main,
    At(&'a Commits),
    /// No pod asks for the code of this job.
    Nothing,
}

impl Job {
    #[must_use]
    pub const fn start(&self) -> Start<'_> {
        match self {
            Self::Plan => Start::Main,
            Self::Build { base } => Start::At(base),
            Self::WriteChecks { .. }
            | Self::TryChecks { .. }
            | Self::Check { .. }
            | Self::Judge { .. }
            | Self::Review { .. }
            | Self::Combine { .. }
            | Self::Land(_)
            | Self::LiveCheck => Start::Nothing,
        }
    }
}

impl Run {
    #[must_use]
    pub const fn start_commits(&self) -> Option<&Commits> {
        match self.job.start() {
            Start::Main => Some(&self.main),
            Start::At(commits) => Some(commits),
            Start::Nothing => None,
        }
    }

    /// The one commit of this repo that its pod may fetch, with everything under it.
    #[must_use]
    pub fn may_read(&self, repo: &Repo) -> Option<&CommitHash> {
        self.start_commits()?.get(repo)
    }

    /// Whether its pod may push to this repo, and then only to the branch of this run.
    #[must_use]
    pub fn may_write(&self, repo: &Repo) -> bool {
        match &self.job {
            Job::Build { base } => base.contains_key(repo),
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Combine { .. }
            | Job::Land(_)
            | Job::LiveCheck => false,
        }
    }
}
