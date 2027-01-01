//! The OAuth web flow of a GitHub App: [`GitHubSignIn::ask`] sends a browser to GitHub, and
//! [`Question::answered_by`] and [`GitHubSignIn::user`] say who came back.

mod transport;

use std::{borrow::Cow, fmt, time::Duration};

use oauth2::{
    AuthType, AuthUrl, AuthorizationCode, ClientId, ClientSecret, CsrfToken, EndpointNotSet,
    EndpointSet, PkceCodeChallenge, PkceCodeVerifier, RedirectUrl, TokenResponse as _, TokenUrl,
    basic::{BasicClient, BasicTokenResponse},
    url::{ParseError, Url},
};
use reqwest::{Client, StatusCode, redirect::Policy};
use serde::Deserialize;
use serde_json::json;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use self::transport::{Http, reason};
use crate::pages::LocalPage;

/// The app on GitHub through which people sign in.
#[derive(Clone, Debug)]
pub struct GitHubSettings {
    /// `https://github.com`, or the site of another GitHub.
    pub web: String,
    /// `https://api.github.com`, or the API of another GitHub.
    pub api: String,
    pub client_id: ClientId,
    pub secret: ClientSecret,
    /// GitHub wants to know who calls.
    pub user_agent: &'static str,
    /// How long GitHub has to say who came back.
    pub limit: Duration,
}

#[derive(Debug, Error)]
pub enum GitHubSettingsError {
    #[error("the address of GitHub is wrong: {0}")]
    Address(#[from] ParseError),
    #[error(transparent)]
    Client(#[from] reqwest::Error),
}

type OAuth = BasicClient<EndpointSet, EndpointNotSet, EndpointNotSet, EndpointNotSet, EndpointSet>;

/// Signs people in. It saves nothing that GitHub gives.
#[derive(Clone, Debug)]
pub struct GitHubSignIn {
    oauth: OAuth,
    http: Http,
    own_user: Url,
    limit: Duration,
}

/// What only the browser that asked can know, until it comes back. It leaves this crate only as
/// a cookie.
#[derive(Debug)]
pub struct Question(Asked);

#[derive(Debug, Deserialize)]
struct Asked {
    state: CsrfToken,
    verifier: PkceCodeVerifier,
    callback: RedirectUrl,
    page: LocalPage,
}

/// What GitHub adds to the address when it sends a browser back. Anyone can write it.
#[derive(Clone, Debug, Default)]
pub struct Answer {
    pub state: Option<String>,
    pub code: Option<String>,
    pub error: Option<String>,
}

/// A yes of a person on GitHub to the question of the same browser.
#[derive(Debug)]
pub struct Consent {
    code: AuthorizationCode,
    verifier: PkceCodeVerifier,
    callback: RedirectUrl,
}

/// Only an answer of GitHub makes one. It stays the same when a person changes their login.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct UserId(u64);

#[derive(Debug, Error)]
pub enum SignInError {
    #[error("this browser did not ask, or too long ago")]
    NotAsked,
    #[error("the person said no on GitHub")]
    Cancelled,
    #[error("GitHub sent a person back with an error: {}", .0.escape_debug())]
    Refused(String),
    #[error("GitHub sent a person back without a code")]
    NoCode,
    #[error("GitHub did not say in time who signs in")]
    Silent(#[from] Elapsed),
    #[error("GitHub did not take the code of a sign-in: {0}")]
    Code(String),
    #[error("GitHub did not say who signs in: {0}")]
    User(#[from] reqwest::Error),
    #[error("GitHub answered {status} when asked who signs in: {}", .message.escape_debug())]
    UserRefused { status: StatusCode, message: String },
}

impl Question {
    /// Where the person wanted to go.
    #[must_use]
    pub const fn page(&self) -> &LocalPage {
        &self.0.page
    }

    pub(crate) fn to_cookie(&self) -> String {
        let Asked {
            state,
            verifier,
            callback,
            page,
        } = &self.0;
        json!({
            "state": state.secret(),
            "verifier": verifier.secret(),
            "callback": callback.as_str(),
            "page": page.as_str(),
        })
        .to_string()
    }

    /// None for a text that is no question.
    pub(crate) fn from_cookie(text: &str) -> Option<Self> {
        serde_json::from_str(text).ok().map(Self)
    }

    /// # Errors
    ///
    /// Returns an error when this answers another question, or when the answer is no.
    pub fn answered_by(self, answer: Answer) -> Result<Consent, SignInError> {
        let Self(asked) = self;
        if answer.state.as_ref() != Some(asked.state.secret()) {
            return Err(SignInError::NotAsked);
        }
        match (answer.error, answer.code) {
            (Some(error), _) if error == "access_denied" => Err(SignInError::Cancelled),
            (Some(error), _) => Err(SignInError::Refused(error)),
            (None, None) => Err(SignInError::NoCode),
            (None, Some(code)) => Ok(Consent {
                code: AuthorizationCode::new(code),
                verifier: asked.verifier,
                callback: asked.callback,
            }),
        }
    }
}

impl GitHubSignIn {
    /// # Errors
    ///
    /// Returns an error when one of the two addresses is none.
    pub fn new(settings: GitHubSettings) -> Result<Self, GitHubSettingsError> {
        let web = settings.web.trim_end_matches('/');
        let api = settings.api.trim_end_matches('/');
        let oauth = BasicClient::new(settings.client_id)
            .set_client_secret(settings.secret)
            .set_auth_type(AuthType::RequestBody)
            .set_auth_uri(AuthUrl::new(format!("{web}/login/oauth/authorize"))?)
            .set_token_uri(TokenUrl::new(format!("{web}/login/oauth/access_token"))?);
        let client = Client::builder()
            .user_agent(settings.user_agent)
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            oauth,
            http: Http(client),
            own_user: Url::parse(&format!("{api}/user"))?,
            limit: settings.limit,
        })
    }

    /// The page of GitHub to which the browser goes, and what it has to remember. GitHub sends
    /// it back to `callback`, which the app has to know.
    #[must_use]
    pub fn ask(&self, callback: Url, page: LocalPage) -> (Url, Question) {
        let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
        let callback = RedirectUrl::from_url(callback);
        let (at_github, state) = self
            .oauth
            .authorize_url(CsrfToken::new_random)
            .set_redirect_uri(Cow::Borrowed(&callback))
            .set_pkce_challenge(challenge)
            .url();
        let question = Question(Asked {
            state,
            verifier,
            callback,
            page,
        });
        (at_github, question)
    }

    /// Who said yes.
    ///
    /// # Errors
    ///
    /// Returns an error when GitHub does not take the code or does not answer in time.
    pub async fn user(&self, consent: Consent) -> Result<UserId, SignInError> {
        timeout(self.limit, async {
            let token = self.exchange(consent).await?;
            self.owner(&token).await
        })
        .await?
    }

    async fn exchange(
        &self,
        Consent {
            code,
            verifier,
            callback,
        }: Consent,
    ) -> Result<BasicTokenResponse, SignInError> {
        self.oauth
            .exchange_code(code)
            .set_pkce_verifier(verifier)
            .set_redirect_uri(Cow::Owned(callback))
            .request_async(&self.http)
            .await
            .map_err(|error| SignInError::Code(reason(error)))
    }

    async fn owner(&self, token: &BasicTokenResponse) -> Result<UserId, SignInError> {
        #[derive(Deserialize)]
        struct User {
            id: u64,
        }

        #[derive(Deserialize)]
        struct Refusal {
            message: String,
        }

        let Http(client) = &self.http;
        let answer = client
            .get(self.own_user.clone())
            .bearer_auth(token.access_token().secret())
            .send()
            .await?;
        let status = answer.status();
        if !status.is_success() {
            let Refusal { message } = answer.json().await?;
            return Err(SignInError::UserRefused { status, message });
        }
        let User { id } = answer.json().await?;
        Ok(UserId(id))
    }
}

impl UserId {
    #[must_use]
    pub const fn get(self) -> u64 {
        self.0
    }
}

impl fmt::Display for UserId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}
