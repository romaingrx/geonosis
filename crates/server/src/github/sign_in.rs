//! Asks GitHub who a person is, with the OAuth web flow of the app.

use std::{borrow::Cow, pin::Pin, time::Duration};

use oauth2::{
    AsyncHttpClient, AuthType, AuthUrl, AuthorizationCode, ClientId, ClientSecret, CsrfToken,
    EndpointNotSet, EndpointSet, HttpRequest, HttpResponse, PkceCodeChallenge, PkceCodeVerifier,
    RedirectUrl, RequestTokenError, TokenResponse as _, TokenUrl,
    basic::{BasicClient, BasicErrorResponse},
    url::{ParseError, Url},
};
use octocrab::Octocrab;
use reqwest::{Client, RequestBuilder, redirect::Policy};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{
    GitHub,
    api::{GitHubError, User},
};
use crate::people::Account;

/// Where a browser starts to sign in.
pub(crate) const WAY_TO_GITHUB: &str = "/api/session/github";

/// Where GitHub sends it back. The app knows this address, see `registration.rs`.
pub(crate) const WAY_BACK: &str = "/api/session/github/callback";

/// For both calls. It is shorter than the limit of a request, so that the person gets a page.
const LIMIT: Duration = Duration::from_secs(5);

#[derive(Debug, Error)]
pub enum SignInError {
    #[error("GitHub did not say in time who signs in")]
    Silent(#[from] Elapsed),
    #[error("GitHub did not take the code of a sign-in: {0}")]
    Code(String),
    #[error("GitHub did not say who signs in: {0}")]
    Person(#[from] GitHubError),
}

type OAuth = BasicClient<EndpointSet, EndpointNotSet, EndpointNotSet, EndpointNotSet, EndpointSet>;

/// Signs people in through the app. It saves nothing that GitHub gives.
#[derive(Clone, Debug)]
pub struct GitHubSignIn {
    oauth: OAuth,
    http: Http,
    api: Octocrab,
}

/// What only the browser that asked can know, until it comes back.
#[derive(Deserialize, Serialize)]
pub(crate) struct Question {
    state: String,
    verifier: String,
}

/// An answer to the question of this browser.
pub(crate) struct Answer {
    code: String,
    verifier: String,
    callback: Url,
}

impl Question {
    pub(crate) fn is_answered_by(&self, state: Option<&str>) -> bool {
        state == Some(&self.state)
    }

    /// `callback` is the address at which the answer arrived.
    pub(crate) fn answer(self, code: String, callback: Url) -> Answer {
        Answer {
            code,
            verifier: self.verifier,
            callback,
        }
    }
}

impl GitHubSignIn {
    pub(super) fn new(
        web: &str,
        api: Octocrab,
        client_id: String,
        secret: String,
    ) -> Result<Self, SignInSettingsError> {
        let address = |path: &str| format!("{}/login/oauth/{path}", web.trim_end_matches('/'));
        let oauth = BasicClient::new(ClientId::new(client_id))
            .set_client_secret(ClientSecret::new(secret))
            .set_auth_type(AuthType::RequestBody)
            .set_auth_uri(AuthUrl::new(address("authorize"))?)
            .set_token_uri(TokenUrl::new(address("access_token"))?);
        let http = Client::builder()
            .user_agent("geonosis")
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            oauth,
            http: Http(http),
            api,
        })
    }

    /// The page of GitHub to which the browser goes, and what it has to remember.
    pub(crate) fn ask(&self, callback: Url) -> (Url, Question) {
        let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
        let (page, state) = self
            .oauth
            .authorize_url(CsrfToken::new_random)
            .set_redirect_uri(Cow::Owned(RedirectUrl::from_url(callback)))
            .set_pkce_challenge(challenge)
            .url();
        let question = Question {
            state: state.into_secret(),
            verifier: verifier.into_secret(),
        };
        (page, question)
    }

    pub(crate) async fn account(&self, answer: Answer) -> Result<Account, SignInError> {
        timeout(LIMIT, self.exchange(answer)).await?
    }

    async fn exchange(&self, answer: Answer) -> Result<Account, SignInError> {
        let token = self
            .oauth
            .exchange_code(AuthorizationCode::new(answer.code))
            .set_pkce_verifier(PkceCodeVerifier::new(answer.verifier))
            .set_redirect_uri(Cow::Owned(RedirectUrl::from_url(answer.callback)))
            .request_async(&self.http)
            .await
            .map_err(|error| SignInError::Code(reason(error)))?;
        let person = self
            .api
            .user_access_token(token.access_token().secret().as_str())
            .map_err(GitHubError::from)?;
        let user: User = person
            .get("/user", None::<&()>)
            .await
            .map_err(GitHubError::from)?;
        Ok(Account {
            system: GitHub::SYSTEM,
            id: user.id.to_string(),
        })
    }
}

/// Our own version of `reqwest`, which `oauth2` does not know yet.
#[derive(Clone, Debug)]
struct Http(Client);

impl<'c> AsyncHttpClient<'c> for Http {
    type Error = reqwest::Error;
    type Future = Pin<Box<dyn Future<Output = reqwest::Result<HttpResponse>> + Send + 'c>>;

    fn call(&'c self, request: HttpRequest) -> Self::Future {
        Box::pin(async move {
            let answer = RequestBuilder::from_parts(self.0.clone(), request.try_into()?)
                .send()
                .await?;
            let mut response = HttpResponse::default();
            *response.status_mut() = answer.status();
            *response.headers_mut() = answer.headers().clone();
            *response.body_mut() = answer.bytes().await?.to_vec();
            Ok(response)
        })
    }
}

#[derive(Debug, Error)]
pub enum SignInSettingsError {
    #[error("the address of GitHub is wrong: {0}")]
    Address(#[from] ParseError),
    #[error(transparent)]
    Client(#[from] reqwest::Error),
}

/// GitHub answers 200 also when it refuses, so its reason hides in an answer that is no token.
fn reason(error: RequestTokenError<reqwest::Error, BasicErrorResponse>) -> String {
    match error {
        RequestTokenError::Parse(unread, body) => {
            serde_json::from_slice::<BasicErrorResponse>(&body)
                .map_or_else(|_| unread.to_string(), |refusal| refusal.to_string())
        }
        RequestTokenError::ServerResponse(refusal) => refusal.to_string(),
        RequestTokenError::Request(error) => error.to_string(),
        RequestTokenError::Other(error) => error,
    }
}
