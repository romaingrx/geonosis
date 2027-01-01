use api::{
    errors::{ErrorBody, ErrorCode},
    sessions::{GitHubAnswer, Session, SignInProblem, SignInQuery, SignInWay},
};
use axum::{Router, extract::State, http::StatusCode, response::Redirect, routing::get};
use axum_extra::extract::CookieJar;
use serde::{Deserialize, Serialize};
use utoipa::OpenApi;

use super::{
    SignIn, Token,
    pages::{ReturnPage, SIGN_IN_PAGE, with_problem},
    service::{EnterError, LoginError, Sessions, SignedIn},
};
use crate::{
    github::{GitHubSignIn, Question, WAY_BACK, WAY_TO_GITHUB},
    http::{Failure, Json, LocalAddress, Query, UsualErrors, cookies, report},
    state::{Depends, People},
};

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

/// What the cookie remembers until GitHub answers.
#[derive(Deserialize, Serialize)]
struct Asked {
    question: Question,
    return_to: String,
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
    jar: CookieJar,
) -> Result<(CookieJar, StatusCode), Failure> {
    if let Some(token) = cookies::session(&jar) {
        Sessions::new(people.pool).leave(&token).await?;
    }
    Ok((cookies::end_session(jar), StatusCode::NO_CONTENT))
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
    jar: CookieJar,
) -> Result<(CookieJar, Redirect), Failure> {
    let page = ReturnPage::parse(query.return_to.as_deref());
    let SignIn::GitHub(github) = &people.sign_in else {
        return Ok((jar, Redirect::to(page.as_str())));
    };
    // GitHub sends the browser back to the number, where the cookies of the name do not exist.
    if let Some(number) = address.at_number() {
        let mut start = number.url(WAY_TO_GITHUB);
        start
            .query_pairs_mut()
            .append_pair("return_to", page.as_str());
        return Ok((jar, Redirect::to(start.as_str())));
    }
    let (at_github, question) = github.ask(address.url(WAY_BACK));
    let asked = serde_json::to_string(&Asked {
        question,
        return_to: page.as_str().to_owned(),
    })
    .map_err(|error| Failure::new(ErrorCode::Internal, &error))?;
    let jar = cookies::keep_question(jar, asked);
    Ok((jar, Redirect::to(at_github.as_str())))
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
    Query(answer): Query<GitHubAnswer>,
    jar: CookieJar,
) -> Result<(CookieJar, Redirect), Failure> {
    let (jar, asked) = cookies::take_question(jar);
    // Another program on this machine can write the cookie too.
    let asked: Option<Asked> = asked.and_then(|text| serde_json::from_str(&text).ok());
    let page = ReturnPage::parse(asked.as_ref().map(|asked| asked.return_to.as_str()));
    let SignIn::GitHub(github) = &people.sign_in else {
        return Ok((jar, Redirect::to(page.as_str())));
    };
    let sessions = Sessions::new(people.pool);
    match enter(&sessions, github, asked, answer, &address).await? {
        Ok(token) => Ok((
            cookies::keep_session(jar, token),
            Redirect::to(page.as_str()),
        )),
        Err(problem) => {
            let page = with_problem(address.url(SIGN_IN_PAGE), problem, &page);
            Ok((jar, Redirect::to(page.as_str())))
        }
    }
}

async fn enter(
    sessions: &Sessions,
    github: &GitHubSignIn,
    asked: Option<Asked>,
    answer: GitHubAnswer,
    address: &LocalAddress,
) -> Result<Result<Token, SignInProblem>, Failure> {
    let question = asked
        .map(|asked| asked.question)
        .filter(|question| question.is_answered_by(answer.state.as_deref()));
    let Some(question) = question else {
        return Ok(Err(SignInProblem::Expired));
    };
    if answer.error.as_deref() == Some("access_denied") {
        return Ok(Err(SignInProblem::Cancelled));
    }
    let Some(code) = answer.code else {
        report(&format_args!(
            "GitHub sent a person back without a code: {:?}",
            answer.error
        ));
        return Ok(Err(SignInProblem::GithubFailed));
    };
    let proof = question.answer(code, address.url(WAY_BACK));
    match sessions.enter(github, proof).await {
        Ok(token) => Ok(Ok(token)),
        Err(EnterError::NoAccess) => Ok(Err(SignInProblem::NoAccess)),
        Err(EnterError::GitHub(error)) => {
            report(&error);
            Ok(Err(SignInProblem::GithubFailed))
        }
        Err(EnterError::Database(error)) => Err(error.into()),
    }
}
