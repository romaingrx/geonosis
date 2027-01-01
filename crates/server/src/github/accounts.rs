//! People and apps on GitHub.

use octocrab::Octocrab;
use serde::Deserialize;

use super::{
    GitHub, GitHubSignIn, SILENCE, SignInSettingsError, WEB,
    api::{GitHubError, Refusal, Repository, Signature},
    rights::{Rights, missing},
};
use crate::people::{Account, Login, System};

/// The app as which core works, with its key.
#[derive(Debug)]
pub struct GitHubApp {
    client: Octocrab,
    own: App,
}

#[derive(Debug, Deserialize)]
struct App {
    slug: String,
    client_id: String,
    owner: Owner,
    permissions: Rights,
}

/// An enterprise has neither.
#[derive(Debug, Deserialize)]
struct Owner {
    login: Option<String>,
    r#type: Option<String>,
}

impl GitHubApp {
    /// Signs in as the app with this id and private key. `api` is `https://api.github.com`, or
    /// the address of the API of another GitHub.
    ///
    /// # Errors
    ///
    /// Returns an error when the key is not the one of the app, or when the app lacks a right.
    pub async fn connect(api: &str, id: u64, private_key: &str) -> Result<Self, GitHubError> {
        let client = Octocrab::builder()
            .base_uri(api)?
            .set_connect_timeout(Some(SILENCE))
            .set_read_timeout(Some(SILENCE))
            .app_from_rsa_pem(id.into(), private_key)?
            .build()?;
        let own: App = client.get("/app", None::<&()>).await?;
        own.check_rights()?;
        Ok(Self { client, own })
    }

    /// Lets people sign in through this app. `web` is `https://github.com`, or the site of
    /// another GitHub, and `secret` belongs to the app.
    ///
    /// # Errors
    ///
    /// Returns an error when `web` is not an address.
    pub fn sign_in(&self, web: &str, secret: String) -> Result<GitHubSignIn, SignInSettingsError> {
        let client_id = self.own.client_id.clone();
        GitHubSignIn::new(web, self.client.clone(), client_id, secret)
    }

    pub(super) const fn client(&self) -> &Octocrab {
        &self.client
    }

    /// The login with which it makes commits.
    pub(super) fn bot(&self) -> String {
        format!("{}[bot]", self.own.slug)
    }
}

impl App {
    fn check_rights(&self) -> Result<(), GitHubError> {
        let Some(right) = missing(&self.permissions) else {
            return Ok(());
        };
        let Owner { login, r#type } = &self.owner;
        let of_owner = match (login, r#type.as_deref()) {
            (Some(login), Some("Organization")) => format!("/organizations/{login}"),
            _ => String::new(),
        };
        let page = format!("{WEB}{of_owner}/settings/apps/{}/permissions", self.slug);
        Err(GitHubError::AppLacks { right, page })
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
