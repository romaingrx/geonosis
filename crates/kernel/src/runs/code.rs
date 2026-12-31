use crate::{
    commits::CommitHash,
    repos::Repo,
    runs::{Job, Run},
};

impl Run {
    /// The one commit of this repo that its pod may fetch, with everything under it.
    #[must_use]
    pub fn may_read(&self, repo: &Repo) -> Option<&CommitHash> {
        match &self.job {
            Job::Build { base } => base.get(repo),
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Combine { .. }
            | Job::Land(_)
            | Job::LiveCheck => None,
        }
    }

    /// Whether its pod may push to this repo, and then only to the branch of this run.
    #[must_use]
    pub fn may_write(&self, repo: &Repo) -> bool {
        match &self.job {
            Job::Build { base } => base.contains_key(repo),
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Combine { .. }
            | Job::Land(_)
            | Job::LiveCheck => false,
        }
    }
}
