//! Answers as GitHub does, also when it refuses.

#![expect(
    clippy::indexing_slicing,
    reason = "a call that this does not know fails the test"
)]

use std::{
    collections::BTreeMap,
    future::pending,
    sync::{Arc, Mutex},
    time::Duration,
};

use auth::{
    ClientId, ClientSecret, Url,
    github::{Answer, GitHubSettings, GitHubSignIn},
};
use axum::{
    Form, Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode, header::AUTHORIZATION},
    routing::{get, post},
};
use base64ct::{Base64UrlUnpadded, Encoding as _};
use serde_json::{Value, json};
use sha2::{Digest as _, Sha256};
use tokio::net::TcpListener;

pub(crate) const SECRET: &str = "secret-of-the-client";
const CLIENT: &str = "client-of-the-app";
const CODE: &str = "code-of-a-yes";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Mood {
    Answers,
    Silent,
    /// It gives a token and then refuses it.
    Refuses,
}

/// What GitHub knows of the page that it showed. Each code counts once.
type Asked = Arc<Mutex<Option<BTreeMap<String, String>>>>;

pub(crate) struct StandIn {
    address: String,
    asked: Asked,
}

impl StandIn {
    pub(crate) async fn new(mood: Mood) -> Self {
        let asked = Asked::default();
        let app = Router::new()
            .route("/login/oauth/access_token", post(token))
            .with_state(Arc::clone(&asked))
            .route("/api/user", get(move |headers| user(headers, mood)));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async { axum::serve(listener, app).await });
        Self { address, asked }
    }

    pub(crate) fn settings(&self, secret: &str) -> GitHubSettings {
        GitHubSettings {
            web: self.address.clone(),
            api: format!("{}/api/", self.address),
            client_id: ClientId::new(CLIENT.to_owned()),
            secret: ClientSecret::new(secret.to_owned()),
            user_agent: "another-product",
            limit: Duration::from_millis(500),
        }
    }

    pub(crate) fn sign_in(&self) -> GitHubSignIn {
        GitHubSignIn::new(self.settings(SECRET)).unwrap()
    }

    /// The person says yes on this page.
    pub(crate) fn allow(&self, page: &Url) -> Answer {
        let authorize = format!("{}/login/oauth/authorize?", self.address);
        assert!(page.as_str().starts_with(&authorize), "{page}");
        let asked: BTreeMap<_, _> = page.query_pairs().into_owned().collect();
        assert_eq!(asked["client_id"], CLIENT);
        assert_eq!(asked["code_challenge_method"], "S256");
        let state = Some(asked["state"].clone());
        *self.asked.lock().unwrap() = Some(asked);
        Answer {
            state,
            code: Some(CODE.to_owned()),
            error: None,
        }
    }
}

/// GitHub answers 200 also when it refuses.
async fn token(
    State(asked): State<Asked>,
    Form(sent): Form<BTreeMap<String, String>>,
) -> Json<Value> {
    let refuse = |error: &str| Json(json!({"error": error, "error_description": "No."}));
    if sent["client_id"] != CLIENT || sent["client_secret"] != SECRET {
        return refuse("incorrect_client_credentials");
    }
    let Some(asked) = asked.lock().unwrap().take() else {
        return refuse("bad_verification_code");
    };
    let challenge = Base64UrlUnpadded::encode_string(&Sha256::digest(&sent["code_verifier"]));
    if sent["code"] != CODE
        || asked["code_challenge"] != challenge
        || asked["redirect_uri"] != sent["redirect_uri"]
    {
        return refuse("bad_verification_code");
    }
    Json(json!({"access_token": "token-of-7", "token_type": "bearer", "scope": ""}))
}

async fn user(headers: HeaderMap, mood: Mood) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    match mood {
        Mood::Silent => pending().await,
        Mood::Refuses => Err((
            StatusCode::FORBIDDEN,
            Json(json!({"message": "Your account\nwas suspended"})),
        )),
        Mood::Answers => {
            assert_eq!(headers[AUTHORIZATION], "Bearer token-of-7");
            assert_eq!(headers["user-agent"], "another-product");
            Ok(Json(json!({"id": 7, "login": "ada"})))
        }
    }
}
