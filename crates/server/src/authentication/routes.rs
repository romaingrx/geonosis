use api::{
    errors::{ErrorBody, ErrorCode},
    sessions::{GitHubAnswer, Session, SignInProblem, SignInQuery, SignInWay},
};
use auth::{
    Cookies, LocalPage,
    github::{Answer, SignInError},
};
use axum::{Router, extract::State, http::StatusCode, response::Redirect, routing::get};
use utoipa::OpenApi;

use super::{
    SignIn,
    pages::{wanted, with_problem},
    service::{EnterError, LoginError, Sessions, SignedIn},
    settings::{GITHUB_LIMIT, QUESTION, SESSION, SIGN_IN_PAGE, WAY_BACK, WAY_TO_GITHUB},
};
use crate::{
    http::{Failure, Json, LocalAddress, Query, REQUEST_LIMIT, UsualErrors},
    reports::report,
    state::{Depends, People},
};

// A slow GitHub must leave time for the page that says so.
const _: () = assert!(GITHUB_LIMIT.as_millis() < REQUEST_LIMIT.as_millis());

#[derive(OpenApi)]
#[openapi(
    paths(get_session, end_session, ask_github, come_back),
    components(schemas(SignInProblem))
)]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/session", get(get_session).delete(end_session))
        .route("/session/github", get(ask_github))
        .route("/session/github/callback", get(come_back))
}

/// Get who is signed in.
#[utoipa::path(
    get,
    path = "/session",
    tag = "sessions",
    responses((status = OK, body = Session), UsualErrors),
)]
async fn get_session(
    State(people): State<People>,
    Depends(signed_in): Depends<SignedIn>,
) -> Result<Json<Session>, Failure> {
    let login = signed_in.login().await?;
    let way = match people.sign_in {
        SignIn::Off(_) => SignInWay::Nothing,
        SignIn::GitHub(_) => SignInWay::Github,
    };
    Ok(Json(Session { login, way }))
}

impl From<LoginError> for Failure {
    fn from(error: LoginError) -> Self {
        let code = match error {
            LoginError::NotAllowed(_) => ErrorCode::NotAllowed,
            LoginError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

/// Sign out on this browser.
#[utoipa::path(
    delete,
    path = "/session",
    tag = "sessions",
    responses((status = NO_CONTENT, description = "The session ended"), UsualErrors),
)]
async fn end_session(
    State(people): State<People>,
    Depends(SignedIn { .. }): Depends<SignedIn>,
    cookies: Cookies,
) -> Result<(Cookies, StatusCode), Failure> {
    if let Some(token) = SESSION.token(&cookies) {
        Sessions::new(people.pool).leave(&token).await?;
    }
    Ok((SESSION.end(cookies), StatusCode::NO_CONTENT))
}

/// Begin to sign in: the browser goes to GitHub, which sends it back.
#[utoipa::path(
    get,
    path = "/session/github",
    tag = "sessions",
    params(SignInQuery),
    responses(
        (status = SEE_OTHER, description = "To GitHub, or to the page when there is no sign-in"),
        (status = BAD_REQUEST, body = ErrorBody),
        (status = INTERNAL_SERVER_ERROR, body = ErrorBody),
    ),
)]
async fn ask_github(
    State(people): State<People>,
    address: LocalAddress,
    Query(query): Query<SignInQuery>,
    cookies: Cookies,
) -> Result<(Cookies, Redirect), Failure> {
    let page = wanted(query.return_to.map_or_default(LocalPage::from));
    let SignIn::GitHub(github) = &people.sign_in else {
        return Ok((cookies, Redirect::to(page.as_str())));
    };
    // GitHub sends the browser back to the number, where the cookies of the name do not exist.
    if let Some(number) = address.at_number() {
        let mut start = number.url(WAY_TO_GITHUB);
        start
            .query_pairs_mut()
            .append_pair("return_to", page.as_str());
        return Ok((cookies, Redirect::to(start.as_str())));
    }
    let (at_github, question) = github.ask(address.url(WAY_BACK), page);
    let cookies = QUESTION.keep(cookies, &question);
    Ok((cookies, Redirect::to(at_github.as_str())))
}

/// Come back from GitHub. It signs the person in, or says on the sign-in page what went wrong.
#[utoipa::path(
    get,
    path = "/session/github/callback",
    tag = "sessions",
    params(GitHubAnswer),
    responses(
        (status = SEE_OTHER, description = "To the page that the person wanted, or to the sign-in page"),
        (status = BAD_REQUEST, body = ErrorBody),
        (status = INTERNAL_SERVER_ERROR, body = ErrorBody),
    ),
)]
async fn come_back(
    State(people): State<People>,
    address: LocalAddress,
    Query(GitHubAnswer { state, code, error }): Query<GitHubAnswer>,
    cookies: Cookies,
) -> Result<(Cookies, Redirect), Failure> {
    let (cookies, asked) = QUESTION.take(cookies);
    let page = asked.as_ref().map(|question| question.page().clone());
    let page = wanted(page.unwrap_or_default());
    let SignIn::GitHub(github) = &people.sign_in else {
        return Ok((cookies, Redirect::to(page.as_str())));
    };
    let answer = Answer { state, code, error };
    let sessions = Sessions::new(people.pool);
    let entered = sessions.enter(github, asked, answer);
    match entered.await {
        Ok(token) => Ok((SESSION.keep(cookies, token), Redirect::to(page.as_str()))),
        Err(refusal) => {
            let start = with_problem(address.url(SIGN_IN_PAGE), problem(refusal)?, &page);
            Ok((cookies, Redirect::to(start.as_str())))
        }
    }
}

/// What the sign-in page says about it. The log has what only we can repair.
fn problem(refusal: EnterError) -> Result<SignInProblem, Failure> {
    let error = match refusal {
        EnterError::NoAccess => return Ok(SignInProblem::NoAccess),
        EnterError::Database(error) => return Err(error.into()),
        EnterError::GitHub(error) => error,
    };
    Ok(match error {
        SignInError::NotAsked => SignInProblem::Expired,
        SignInError::Cancelled => SignInProblem::Cancelled,
        SignInError::Refused(_)
        | SignInError::NoCode
        | SignInError::Silent(_)
        | SignInError::Code(_)
        | SignInError::User(_)
        | SignInError::UserRefused { .. } => {
            report(&error);
            SignInProblem::GithubFailed
        }
    })
}
