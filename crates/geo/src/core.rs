use std::time::Duration;

use api::{
    code::{CodePart, CodePiece},
    decisions::NewQuestion,
    errors::ErrorBody,
    messages::UnreadMessages,
    runs::{Assignment, ConversationPart, ConversationPiece, HandIn, Kept},
};
use backon::Retryable as _;
use reqwest::{Client, RequestBuilder, StatusCode, redirect::Policy};
use serde::{Serialize, de::DeserializeOwned};
use thiserror::Error;
use uuid::Uuid;

use crate::{
    patience::PATIENCE,
    token::{TokenError, TokenFile},
};

const CALL_LIMIT: Duration = Duration::from_secs(30);

pub(crate) struct Core {
    http: Client,
    address: String,
    token: TokenFile,
}

/// Of what a run tells core while it works.
pub(crate) trait Part: Serialize + Send + Sync {
    type Piece: Clone + Serialize + Send + Sync;

    /// Where core takes it.
    const PATH: &str;

    fn new(position: u64, pieces: Vec<Self::Piece>) -> Self;
}

impl Part for ConversationPart {
    type Piece = ConversationPiece;

    const PATH: &str = "run/conversation";

    fn new(position: u64, pieces: Vec<Self::Piece>) -> Self {
        Self { position, pieces }
    }
}

impl Part for CodePart {
    type Piece = CodePiece;

    const PATH: &str = "run/code";

    fn new(position: u64, pieces: Vec<Self::Piece>) -> Self {
        Self { position, pieces }
    }
}

#[derive(Debug, Error)]
pub enum CoreError {
    #[error(transparent)]
    Token(#[from] TokenError),
    #[error("cannot make calls")]
    Start(#[source] reqwest::Error),
    #[error("core does not answer")]
    Silent(#[source] reqwest::Error),
    #[error("core answered {status} with something that nobody can read")]
    Unreadable {
        status: StatusCode,
        source: serde_json::Error,
    },
    #[error("core failed with {0}")]
    Broken(StatusCode),
    #[error("core refused with {status}: {message}")]
    Refused { status: StatusCode, message: String },
}

impl CoreError {
    pub(crate) const fn can_go_away(&self) -> bool {
        match self {
            Self::Silent(_) | Self::Broken(_) => true,
            Self::Token(_) | Self::Start(_) | Self::Unreadable { .. } | Self::Refused { .. } => {
                false
            }
        }
    }
}

impl Core {
    pub(crate) fn new(address: &str, token: &TokenFile) -> Result<Self, CoreError> {
        // A redirect would turn a hand-in into a question.
        let http = Client::builder()
            .redirect(Policy::none())
            // The settings of a repo can name one, which would then get the token.
            .no_proxy()
            .build()
            .map_err(CoreError::Start)?;
        Ok(Self {
            http,
            address: address.to_owned(),
            token: token.clone(),
        })
    }

    pub(crate) async fn assignment(&self) -> Result<Assignment, CoreError> {
        let answer = self.call("run", |to| self.http.get(to)).await?;
        answer.read()
    }

    pub(crate) async fn ask(&self, question: &NewQuestion) -> Result<(), CoreError> {
        self.call("run/question", |to| self.http.post(to).json(question))
            .await?;
        Ok(())
    }

    /// The same part can come twice.
    pub(crate) async fn keep<P: Part>(&self, part: &P) -> Result<Kept, CoreError> {
        let answer = self
            .call(P::PATH, |to| self.http.post(to).json(part))
            .await?;
        answer.read()
    }

    pub(crate) async fn unread_messages(&self) -> Result<UnreadMessages, CoreError> {
        let answer = self.call("run/messages", |to| self.http.get(to)).await?;
        answer.read()
    }

    /// Waits for one, but less than [`CALL_LIMIT`].
    pub(crate) async fn next_messages(&self) -> Result<UnreadMessages, CoreError> {
        let path = "run/messages?wait=true";
        let answer = self.call(path, |to| self.http.get(to)).await?;
        answer.read()
    }

    /// Says that the agent read this message. Saying it again is fine.
    pub(crate) async fn confirm(&self, message: Uuid) -> Result<(), CoreError> {
        let path = format!("run/messages/{message}/read");
        self.call(&path, |to| self.http.post(to)).await?;
        Ok(())
    }

    pub(crate) async fn hand_in(&self, handed_in: &HandIn) -> Result<(), CoreError> {
        // Core makes the parts of a large change over several calls.
        while self
            .call("run/result", |to| self.http.post(to).json(handed_in))
            .await?
            .status
            == StatusCode::ACCEPTED
        {}
        Ok(())
    }

    async fn call(
        &self,
        path: &str,
        request: impl Fn(&str) -> RequestBuilder + Send + Sync,
    ) -> Result<Answer, CoreError> {
        let address = format!("{}/api/{path}", self.address);
        let call = async || {
            let token = self.token.read().await?;
            answer(request(&address).bearer_auth(token.as_str())).await
        };
        call.retry(PATIENCE).when(CoreError::can_go_away).await
    }
}

struct Answer {
    status: StatusCode,
    body: Vec<u8>,
}

impl Answer {
    fn read<T: DeserializeOwned>(&self) -> Result<T, CoreError> {
        serde_json::from_slice(&self.body).map_err(|source| CoreError::Unreadable {
            status: self.status,
            source,
        })
    }
}

async fn answer(request: RequestBuilder) -> Result<Answer, CoreError> {
    let response = request
        .timeout(CALL_LIMIT)
        .send()
        .await
        .map_err(CoreError::Silent)?;
    let status = response.status();
    let body = response.bytes().await.map_err(CoreError::Silent)?.into();
    let answer = Answer { status, body };
    if status.is_success() {
        Ok(answer)
    } else if status.is_server_error() {
        Err(CoreError::Broken(status))
    } else {
        let ErrorBody { message, .. } = answer.read()?;
        Err(CoreError::Refused { status, message })
    }
}
