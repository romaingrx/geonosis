//! People and apps on GitHub.

use std::collections::BTreeMap;

use octocrab::Octocrab;
use serde::Deserialize;

use super::{
    GitHub, WEB,
    api::{GitHubError, Refusal, Repository, Signature},
    rights::missing,
};
use crate::people::{Account, Login, System};

#[derive(Deserialize)]
pub(super) struct App {
    slug: String,
    owner: Owner,
    permissions: BTreeMap<String, String>,
}

#[derive(Deserialize)]
#[serde(tag = "type")]
enum Owner {
    Organization {
        login: String,
    },
    #[serde(other)]
    Person,
}

impl App {
    /// The app as which this client signs in.
    pub(super) async fn of(client: &Octocrab) -> Result<Self, GitHubError> {
        Ok(client.get("/app", None::<&()>).await?)
    }

    pub(super) fn check_rights(&self) -> Result<(), GitHubError> {
        let Some(right) = missing(&self.permissions) else {
            return Ok(());
        };
        let of_owner = match &self.owner {
            Owner::Organization { login } => format!("/organizations/{login}"),
            Owner::Person => String::new(),
        };
        let page = format!("{WEB}{of_owner}/settings/apps/{}/permissions", self.slug);
        Err(GitHubError::AppLacks { right, page })
    }

    /// The login with which it makes commits.
    pub(super) fn bot(&self) -> String {
        format!("{}[bot]", self.slug)
    }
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
