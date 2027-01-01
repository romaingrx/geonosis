//! People and apps on GitHub.

use octocrab::Octocrab;
use serde::Deserialize;

use super::{
    GitHub,
    api::{GitHubError, Refusal, Repository, Signature},
};
use crate::people::{Account, Login, System};

/// The login with which the app makes commits.
pub(super) async fn bot(app: &Octocrab) -> Result<String, GitHubError> {
    #[derive(Deserialize)]
    struct AppAnswer {
        slug: String,
    }
    let AppAnswer { slug } = app.get("/app", None::<&()>).await?;
    Ok(format!("{slug}[bot]"))
}

impl GitHub {
    /// Where the people who work with it have their accounts.
    pub const SYSTEM: System = System::Github;

    /// # Errors
    ///
    /// Returns an error when GitHub does not know this login or does not answer.
    pub async fn account(&self, login: &Login) -> Result<Account, GitHubError> {
        let user = self.any()?.user_with_login(login.as_str()).await;
        let user = user.map_err(|error| {
            if error.is(Refusal::NotFound) {
                GitHubError::UnknownPerson(login.as_str().to_owned())
            } else {
                error
            }
        })?;
        Ok(Account {
            system: Self::SYSTEM,
            id: user.id.to_string(),
        })
    }

    /// Asks each time, because people change their names.
    pub(crate) async fn author(&self, account: &Account) -> Result<Signature, GitHubError> {
        let System::Github = account.system;
        Ok(self.any()?.user_with_id(&account.id).await?.signature())
    }

    /// Each repo sees the same people.
    fn any(&self) -> Result<&Repository, GitHubError> {
        self.repositories.values().next().ok_or(GitHubError::NoRepo)
    }
}
