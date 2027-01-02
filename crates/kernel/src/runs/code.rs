use crate::{
    commits::CommitHash,
    repos::{Change, Commits, Repo},
    runs::{Job, Run},
};

/// The code that a pod starts from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start<'a> {
    /// Main at the time of asking, which core saves with the run.
    Main,
    /// The same, with main of the repo of the hidden checks.
    MainAndChecks,
    At(&'a Commits),
    /// Its pod can also read the head, but does not start there: words in it could steer an agent.
    BaseOf(&'a Change),
    /// No pod asks for the code of this job.
    Nothing,
}

impl Job {
    #[must_use]
    pub const fn start(&self) -> Start<'_> {
        match self {
            Self::Plan | Self::TryChecks { .. } => Start::Main,
            Self::Build { start, .. } => Start::At(start),
            Self::WriteChecks { .. } => Start::MainAndChecks,
            Self::Check { change, .. } | Self::Compare { change } | Self::Review { change } => {
                Start::BaseOf(change)
            }
            Self::Combine { .. } | Self::Land(_) | Self::LiveCheck => Start::Nothing,
        }
    }

    /// The hidden checks that its pod runs.
    #[must_use]
    pub const fn checks(&self) -> Option<&CommitHash> {
        match self {
            Self::TryChecks { checks } | Self::Check { checks, .. } => Some(checks),
            Self::Plan
            | Self::WriteChecks { .. }
            | Self::Build { .. }
            | Self::Compare { .. }
            | Self::Review { .. }
            | Self::Combine { .. }
            | Self::Land(_)
            | Self::LiveCheck => None,
        }
    }
}

impl Run {
    #[must_use]
    pub const fn start_commits(&self) -> Option<&Commits> {
        match self.job.start() {
            Start::Main | Start::MainAndChecks => Some(&self.main),
            Start::At(commits) => Some(commits),
            Start::BaseOf(change) => Some(&change.base),
            Start::Nothing => None,
        }
    }

    /// The one commit of this repo that its pod may fetch, with everything under it.
    #[must_use]
    pub fn may_read(&self, repo: &Repo, checks_repo: Option<&Repo>) -> Option<CommitHash> {
        match (self.job.checks(), self.job.start()) {
            (Some(checks), _) if Some(repo) == checks_repo => Some(checks.clone()),
            (_, Start::Main | Start::MainAndChecks | Start::At(_)) => {
                self.start_commits()?.get(repo).cloned()
            }
            (_, Start::BaseOf(change)) => change.head().remove(repo),
            (_, Start::Nothing) => None,
        }
    }

    /// Whether its pod may push to this repo, and then only to the branch of this run.
    #[must_use]
    pub fn may_write(&self, repo: &Repo, checks_repo: Option<&Repo>) -> bool {
        match &self.job {
            Job::Build { base, .. } => base.contains_key(repo),
            Job::WriteChecks { .. } => Some(repo) == checks_repo,
            Job::Plan
            | Job::TryChecks { .. }
            | Job::Check { .. }
            | Job::Compare { .. }
            | Job::Review { .. }
            | Job::Combine { .. }
            | Job::Land(_)
            | Job::LiveCheck => false,
        }
    }
}
