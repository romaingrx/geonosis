//! What `geo` asks core about its run. The token says which run it is.

use std::time::Duration;

use api::{
    errors::ErrorBody,
    runs::{Assignment, HandIn},
};
use reqwest::{Client, RequestBuilder, Response, StatusCode};
use thiserror::Error;

use crate::{
    patience::patiently,
    token::{TokenError, TokenFile},
};

const CALL_LIMIT: Duration = Duration::from_secs(30);

pub(crate) struct Core {
    http: Client,
    address: String,
    token: TokenFile,
}

#[derive(Debug, Error)]
pub enum CoreError {
    #[error(transparent)]
    Token(#[from] TokenError),
    #[error("core does not answer: {0}")]
    Silent(#[source] reqwest::Error),
    #[error("core gave an answer that nobody can read: {0}")]
    Unreadable(#[source] reqwest::Error),
    #[error("core failed with {0}")]
    Broken(StatusCode),
    #[error("core refused with {status}: {message}")]
    Refused { status: StatusCode, message: String },
}

impl CoreError {
    const fn can_go_away(&self) -> bool {
        match self {
            Self::Silent(_) | Self::Broken(_) => true,
            Self::Token(_) | Self::Unreadable(_) | Self::Refused { .. } => false,
        }
    }
}

impl Core {
    pub(crate) fn new(address: &str, token: &TokenFile) -> Self {
        Self {
            http: Client::new(),
            address: address.to_owned(),
            token: token.clone(),
        }
    }

    pub(crate) async fn assignment(&self) -> Result<Assignment, CoreError> {
        self.call("run", |to| self.http.get(to))
            .await?
            .json()
            .await
            .map_err(CoreError::Unreadable)
    }

    pub(crate) async fn hand_in(&self, handed_in: &HandIn) -> Result<(), CoreError> {
        self.call("run/result", |to| self.http.post(to).json(handed_in))
            .await?;
        Ok(())
    }

    async fn call(
        &self,
        path: &str,
        request: impl Fn(&str) -> RequestBuilder + Send + Sync,
    ) -> Result<Response, CoreError> {
        let address = format!("{}/api/{path}", self.address);
        patiently(CoreError::can_go_away, async || {
            let token = self.token.read().await?;
            answer(request(&address).bearer_auth(token.as_str())).await
        })
        .await
    }
}

async fn answer(request: RequestBuilder) -> Result<Response, CoreError> {
    let response = request
        .timeout(CALL_LIMIT)
        .send()
        .await
        .map_err(CoreError::Silent)?;
    let status = response.status();
    if status.is_success() {
        Ok(response)
    } else if status.is_server_error() {
        Err(CoreError::Broken(status))
    } else {
        let body: ErrorBody = response.json().await.map_err(CoreError::Unreadable)?;
        Err(CoreError::Refused {
            status,
            message: body.message,
        })
    }
}
