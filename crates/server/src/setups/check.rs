//! What makes a setup wrong, whoever wrote it.

use kernel::{ids::PersonId, repos::Repo};
use sqlx::PgPool;
use thiserror::Error;

use super::{Proof, Settings, Setup};
use crate::people::{self, EnrollError, Login, System};

#[derive(Debug, Error)]
pub(crate) enum InvalidSetup {
    #[error("`repos` is empty")]
    NoRepo,
    #[error("`{}` holds hidden checks, so it cannot be one of the `repos` of a product", .0.as_str())]
    OpenChecks(Repo),
    #[error("core does not know the owner `{0}`")]
    UnknownOwner(String),
    #[error("core does not know the account of the owner `{0}`. Start it once for this person")]
    NoAccount(String),
}

#[derive(Clone, Copy, Debug)]
pub(crate) enum Owner {
    /// The person who starts core, who is saved after the checks.
    Starting,
    Known(PersonId),
}

impl Settings {
    /// Refuses one of its `repos` that is in `hidden`, the repos with hidden checks.
    pub(crate) fn check_repos<'a>(
        &self,
        hidden: impl IntoIterator<Item = &'a Repo>,
    ) -> Result<(), InvalidSetup> {
        if self.repos.is_empty() {
            return Err(InvalidSetup::NoRepo);
        }
        // GitHub does not tell capital letters from small ones.
        let is_same = |one: &Repo, other: &Repo| one.as_str().eq_ignore_ascii_case(other.as_str());
        let open = hidden.into_iter().find_map(|hidden| {
            let mut repos = self.repos.iter().map(|repo| &repo.0);
            repos.find(|repo| is_same(repo, hidden))
        });
        open.map_or(Ok(()), |repo| Err(InvalidSetup::OpenChecks(repo.clone())))
    }
}

impl Setup {
    /// Its owner needs an account on the code host, for the commits.
    pub(crate) async fn check(
        &self,
        pool: &PgPool,
        starting: &Login,
        code_host: System,
    ) -> Result<Result<Owner, InvalidSetup>, EnrollError> {
        let hidden = match &self.settings.proof {
            Proof::HiddenChecks(hidden) => Some(&hidden.checks_repo.0),
            Proof::RepoChecks => None,
        };
        if let Err(mistake) = self.settings.check_repos(hidden) {
            return Ok(Err(mistake));
        }
        let owner = &self.settings.owner.0;
        if owner.as_str().eq_ignore_ascii_case(starting.as_str()) {
            return Ok(Ok(Owner::Starting));
        }
        let name = || owner.as_str().to_owned();
        let Some(person) = people::find(pool, owner).await? else {
            return Ok(Err(InvalidSetup::UnknownOwner(name())));
        };
        let account = people::account(pool, person, code_host).await?;
        Ok(match account {
            Some(_) => Ok(Owner::Known(person)),
            None => Err(InvalidSetup::NoAccount(name())),
        })
    }
}
