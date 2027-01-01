//! How a person gets their own app: GitHub makes it from a manifest, and gives its id and key
//! for a code.

use std::{fmt, str::FromStr};

use octocrab::Octocrab;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

use super::{
    SILENCE, WEB,
    api::GitHubError,
    rights::{Rights, needed},
};
use crate::{address::SCHEME, authentication::WAY_BACK};

const HOMEPAGE: &str = "https://github.com/romaingrx/geonosis";
/// Where `just web` serves the page.
const PAGE_PORT: u16 = 5173;
const NAME_LIMIT: usize = 34;

/// It needs no escaping on a page.
#[derive(Clone, Debug)]
pub struct AppName(String);

#[derive(Debug, Error)]
#[error("a name has at most {NAME_LIMIT} letters, digits and hyphens")]
pub struct InvalidAppName;

impl FromStr for AppName {
    type Err = InvalidAppName;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        let is_allowed = |sign: char| sign.is_ascii_alphanumeric() || sign == '-';
        ((1..=NAME_LIMIT).contains(&text.len()) && text.chars().all(is_allowed))
            .then(|| Self(text.to_owned()))
            .ok_or(InvalidAppName)
    }
}

/// One start of the command that makes an app.
#[derive(Debug)]
pub struct Registration {
    client: Octocrab,
    name: AppName,
    port: u16,
    /// Only who reads the output of the command knows it. GitHub gives it back with the code.
    secret: String,
}

#[derive(Serialize)]
struct Manifest<'a> {
    name: &'a str,
    url: &'a str,
    redirect_url: String,
    callback_urls: [String; 1],
    public: bool,
    default_permissions: Rights,
}

#[derive(Deserialize)]
pub(super) struct NewApp {
    pub(super) id: u64,
    slug: String,
    pub(super) pem: String,
    pub(super) client_secret: String,
}

impl NewApp {
    pub(super) fn install_page(&self) -> String {
        format!("{WEB}/apps/{}/installations/new", self.slug)
    }

    pub(super) fn settings_page(&self) -> String {
        format!("{WEB}/settings/apps/{}", self.slug)
    }
}

impl Registration {
    /// `api` is the address of the API of GitHub, and `port` of this machine is where the page is.
    ///
    /// # Errors
    ///
    /// Returns an error when `api` is not an address.
    pub fn new(api: &str, name: AppName, port: u16) -> Result<Self, GitHubError> {
        let client = Octocrab::builder()
            .base_uri(api)?
            .set_connect_timeout(Some(SILENCE))
            .set_read_timeout(Some(SILENCE))
            .build()?;
        Ok(Self {
            client,
            name,
            port,
            secret: Uuid::new_v4().simple().to_string(),
        })
    }

    /// Where the person begins.
    #[must_use]
    pub fn page(&self) -> String {
        format!("http://127.0.0.1:{}/{}", self.port, self.secret)
    }

    pub(super) fn is_ours(&self, secret: &str) -> bool {
        self.secret == secret
    }

    pub(super) fn html(&self) -> serde_json::Result<String> {
        let manifest = serde_json::to_string(&Manifest {
            name: &self.name.0,
            url: HOMEPAGE,
            redirect_url: format!("http://127.0.0.1:{}/created", self.port),
            callback_urls: [format!(
                "{}://127.0.0.1:{PAGE_PORT}{WAY_BACK}",
                SCHEME.as_str()
            )],
            public: false,
            default_permissions: needed(),
        })?;
        Ok(format!(
            include_str!("registration.html"),
            action = format_args!("{WEB}/settings/apps/new?state={}", self.secret),
            manifest = manifest,
            name = self.name,
        ))
    }

    /// GitHub takes each code once.
    pub(super) async fn exchange(&self, code: &str) -> Result<NewApp, GitHubError> {
        let path = format!("/app-manifests/{code}/conversions");
        Ok(self.client.post(path, None::<&()>).await?)
    }
}

impl fmt::Display for AppName {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
