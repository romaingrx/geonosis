//! GitHub, as the place where the code is.
//!
//! Core keeps nothing about it here. The marks on GitHub say what became of a run, so any
//! server can go on with what another one began.

mod accounts;
mod api;
mod app_files;
mod combining;
mod git;
mod landing;
mod marks;
mod reading;
mod registration;
mod rights;
mod routes;
mod squashing;

use std::{
    collections::{BTreeMap, BTreeSet},
    time::Duration,
};

use async_trait::async_trait;
use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Commits, Edit, Repo},
    runs::{Job, Landing, Moment, Run},
};
use octocrab::Octocrab;

pub(crate) use self::api::CommitWords;
pub(crate) use self::git::GitService;
pub(crate) use self::marks::PartNumber;
use self::{accounts::App, api::Repository, marks::Mark};
pub use self::{
    api::{GitHubError, Refusal},
    app_files::{APP_ID, AppFiles, AppFilesError},
    registration::{AppName, InvalidAppName, Registration},
    rights::Right,
    routes::{RegisterError, register},
};
use crate::reconciler::{CodeHost, OutsideError, Progress};

/// Where people see it.
const WEB: &str = "https://github.com";

/// So that GitHub does not refuse a build with many parts.
pub(crate) const CALLS_AT_ONCE: usize = 16;

/// How long a connection may be silent. Core has its own limit for a whole call.
const SILENCE: Duration = Duration::from_secs(10);

/// The repos that core works in, each through the installation of the same GitHub App.
#[derive(Clone, Debug, Default)]
pub struct GitHub {
    repositories: BTreeMap<Repo, Repository>,
}

impl GitHub {
    /// Signs in as the app with this id and private key. `api` is `https://api.github.com`, or
    /// the address of the API of another GitHub.
    ///
    /// # Errors
    ///
    /// Returns an error when the key is not the one of the app, or when the app cannot reach
    /// one of the repos.
    pub async fn connect(
        api: &str,
        app_id: u64,
        private_key: &str,
        repos: BTreeSet<Repo>,
    ) -> Result<Self, GitHubError> {
        let app = Octocrab::builder()
            .base_uri(api)?
            .set_connect_timeout(Some(SILENCE))
            .set_read_timeout(Some(SILENCE))
            .app_from_rsa_pem(app_id.into(), private_key)?
            .build()?;
        let own = App::of(&app).await?;
        own.check_rights()?;
        let bot = own.bot();
        let mut repositories = BTreeMap::new();
        for repo in repos {
            let repository = Repository::connect(&app, &bot, &repo)
                .await
                .map_err(|cause| GitHubError::Unreachable {
                    repo: repo.clone(),
                    cause: cause.into(),
                })?;
            repositories.insert(repo, repository);
        }
        Ok(Self { repositories })
    }

    fn repository(&self, repo: &Repo) -> Result<&Repository, GitHubError> {
        self.repositories
            .get(repo)
            .ok_or_else(|| GitHubError::NotConnected(repo.clone()))
    }
}

impl From<GitHubError> for OutsideError {
    fn from(error: GitHubError) -> Self {
        Self::Failed(error.into())
    }
}

#[async_trait]
impl CodeHost for GitHub {
    async fn main_commit(&self, repo: &Repo) -> Result<CommitHash, OutsideError> {
        Ok(self.repository(repo)?.main_commit().await?)
    }

    async fn carry_on(&self, run: &Run, now: Moment) -> Result<Option<Progress>, OutsideError> {
        Ok(match &run.job {
            Job::Combine { base, .. } => combining::seen(self, run.id, base)
                .await?
                .map(Progress::from),
            Job::Land(landing) => {
                landing::carry_on(self.repository(&landing.repo)?, run, landing, now).await?
            }
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Review { .. }
            | Job::LiveCheck => None,
        })
    }

    async fn combine(
        &self,
        run: RunId,
        edits: &[Edit],
        base: &Commits,
    ) -> Result<(), OutsideError> {
        Ok(combining::combine(self, run, edits, base).await?)
    }

    /// Only leaves the mark. [`Self::carry_on`] does the rest, so there is one way to land, also
    /// after a stop.
    async fn start_landing(&self, run: RunId, landing: &Landing) -> Result<(), OutsideError> {
        let repository = self.repository(&landing.repo)?;
        if Mark::all(repository, run).await?.is_empty() {
            Mark::Landing.leave(repository, run, &landing.head).await?;
        }
        Ok(())
    }
}
