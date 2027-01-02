use api::{
    code::CodePart,
    decisions::NewQuestion,
    errors::{ErrorBody, ErrorCode},
    runs::{Assignment, ConversationPart, ConversationPiece, HandIn, Kept},
    signals::Signal,
};
use axum::{
    Router,
    extract::{FromRequestParts, State},
    http::{StatusCode, request::Parts},
    middleware,
    routing::{get, post},
};
use kernel::{
    ids::RunId,
    runs::{Moment, NotAccepted, Run},
};
use sqlx::PgPool;
use thiserror::Error;
use tokio::{
    sync::OwnedSemaphorePermit,
    task::JoinError,
    time::{error::Elapsed, timeout},
};
use utoipa::OpenApi;

use super::{
    HandInError, HandedIn, InvalidHandIn, Runs,
    assignment::AssignmentError,
    code::{self, AddCodeError},
    conversation::log_behind,
    squashing::Squashed,
};
use crate::{
    conversations::AppendError,
    decisions::{InvalidQuestion, RunQuestion, RunQuestionError},
    http::{self, Failure, Json, OpenRequests, REQUEST_LIMIT, TooManyRequests, UsualErrors},
    issues::InvalidPlan,
    journal::JournalError,
    keys::Key as _,
    moments,
    products::Product,
    reports::report,
    signals,
    state::{Depends, Pods},
};

#[derive(OpenApi)]
#[openapi(paths(get_assignment, ask, add_to_conversation, add_code, hand_in))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<Pods> {
    Router::new()
        .route("/run", get(get_assignment))
        .route("/run/question", post(ask))
        .route("/run/conversation", post(add_to_conversation))
        .route("/run/code", post(add_code))
        .route("/run/result", post(hand_in))
        .layer(middleware::from_fn(http::finish))
}

/// The run of the pod that asks. No path names a run, so a pod cannot ask for another one.
#[derive(Clone)]
pub(crate) struct Own {
    pub(crate) run: RunId,
    pub(crate) product: Product,
    runs: Runs,
    open_requests: OpenRequests,
}

#[derive(Debug, Error)]
#[error("core has no settings for the product of this run")]
struct UnknownProduct;

#[derive(Debug, Error)]
pub(crate) enum NotOpen {
    #[error(transparent)]
    Busy(#[from] TooManyRequests),
    #[error("a query broke off")]
    Broken(#[from] JoinError),
    #[error("a query did not end in time")]
    Late(#[from] Elapsed),
    #[error(transparent)]
    Refused(#[from] HandInError),
}

impl Own {
    async fn new(
        state: &Pods,
        runs: Runs,
        run: RunId,
        permit: OwnedSemaphorePermit,
    ) -> Result<Self, Failure> {
        let asking = runs.clone();
        let name = counted(permit, async move { asking.product(run).await });
        let name = name.await.map_err(NotOpen::from)??;
        let product = state.products.find(&name).cloned();
        Ok(Self {
            run,
            product: product.ok_or_else(|| Failure::new(ErrorCode::Internal, &UnknownProduct))?,
            runs,
            open_requests: state.open_requests.clone(),
        })
    }

    /// Counts as an open request of this run until it is dropped.
    pub(crate) fn admit(&self) -> Result<OwnedSemaphorePermit, TooManyRequests> {
        self.open_requests.admit(self.run)
    }

    /// The run, which must still be at work. Only the query counts as an open request, because
    /// GitHub can keep the rest of a request waiting.
    pub(crate) async fn open(&self, now: Moment) -> Result<Run, NotOpen> {
        Ok(counted(self.admit()?, self.clone().at_work(now)).await??)
    }

    /// The same, but it waits while the run has too many open requests.
    pub(crate) async fn open_in_turn(&self, now: Moment) -> Result<Run, NotOpen> {
        Ok(self.in_turn(self.clone().at_work(now)).await??)
    }

    /// Only the query counts as an open request, and it waits while the run has too many.
    pub(crate) async fn in_turn<T: Send + 'static>(
        &self,
        query: impl Future<Output = T> + Send + 'static,
    ) -> Result<T, NotOpen> {
        let answer = async {
            let permit = self.open_requests.admit_in_turn(self.run).await?;
            Ok(counted(permit, query).await?)
        };
        timeout(REQUEST_LIMIT, answer).await?
    }

    async fn at_work(self, now: Moment) -> Result<Run, HandInError> {
        self.runs.open(&self.product, self.run, now).await
    }
}

/// The query holds the permit until it ends, also when the caller hangs up.
async fn counted<T: Send + 'static>(
    permit: OwnedSemaphorePermit,
    query: impl Future<Output = T> + Send + 'static,
) -> Result<T, JoinError> {
    tokio::spawn(async move {
        let answer = query.await;
        drop(permit);
        answer
    })
    .await
}

impl FromRequestParts<Pods> for Own {
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &Pods) -> Result<Self, Failure> {
        let Depends(runs) = Depends::<Runs>::from_request_parts(parts, state).await?;
        let run = runs.asking()?;
        Self::new(state, runs, run, state.open_requests.admit(run)?).await
    }
}

/// The same, but it waits while the run has too many open requests. Only for a route that ends
/// when its caller hangs up, because others would pile up.
pub(crate) struct OwnInTurn(pub(crate) Own);

impl FromRequestParts<Pods> for OwnInTurn {
    type Rejection = Failure;

    async fn from_request_parts(parts: &mut Parts, state: &Pods) -> Result<Self, Failure> {
        let Depends(runs) = Depends::<Runs>::from_request_parts(parts, state).await?;
        let run = runs.asking()?;
        let permit = state.open_requests.admit_in_turn(run).await?;
        Ok(Self(Own::new(state, runs, run, permit).await?))
    }
}

/// Get the work of the run that asks. Asking again is fine.
#[utoipa::path(
    get,
    path = "/run",
    tag = "runs",
    responses(
        (status = OK, body = Assignment),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_assignment(State(pods): State<Pods>, own: Own) -> Result<Json<Assignment>, Failure> {
    let _permit = own.admit()?;
    let now = moments::now()?;
    let assignment = own
        .runs
        .assignment(&own.product, own.run, now, pods.product_addresses.as_ref())
        .await?;
    Ok(Json(assignment))
}

/// Ask the owner of the issue something. The run goes on, and the next run of the same job gets
/// the answer. The same question can come twice.
#[utoipa::path(
    post,
    path = "/run/question",
    tag = "runs",
    request_body = NewQuestion,
    responses(
        (status = NO_CONTENT, description = "It is saved"),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn ask(own: Own, Json(question): Json<NewQuestion>) -> Result<StatusCode, Failure> {
    let question = RunQuestion::try_from(question)?;
    let _permit = own.open_requests.admit(own.run)?;
    let now = moments::now()?;
    let product = &own.product.name;
    own.runs.ask(product, own.run, &question, now).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Add to what core keeps of the agent's words. No pod can read them.
#[utoipa::path(
    post,
    path = "/run/conversation",
    tag = "runs",
    request_body = ConversationPart,
    responses(
        (status = OK, body = Kept),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn add_to_conversation(
    State(pods): State<Pods>,
    own: Own,
    Json(part): Json<ConversationPart>,
) -> Result<Json<Kept>, Failure> {
    own.open(moments::now()?).await?;
    let _permit = own.admit()?;
    let kept = pods
        .conversations
        .append(own.run, part.position, &part.pieces)
        .await;
    // The issue shows how much core has, also that a first part was refused.
    if part.position == 0 || part.pieces.contains(&ConversationPiece::End) {
        tell(&pods.pool, &Signal::Saved).await;
    }
    let next = kept.map_err(|error| refusal(own.run, &error))?;
    // `geo` does not wait for it, because it can take long after a restart of core.
    tokio::spawn(async move {
        if let Err(error) = own.runs.translate(own.run, &pods.conversations).await {
            log_behind(own.run, &error);
        }
        let run = own.run.uuid();
        tell(&pods.pool, &Signal::Conversation { run }).await;
    });
    Ok(Json(Kept { next }))
}

/// What it tells of is kept already, so a failure changes nothing for the caller.
async fn tell(pool: &PgPool, signal: &Signal) {
    if let Err(error) = signals::send(pool, signal).await {
        report(&error);
    }
}

/// Add to what core keeps of the code of a build. An empty part says that nothing changed.
#[utoipa::path(
    post,
    path = "/run/code",
    tag = "runs",
    request_body = CodePart,
    responses(
        (status = OK, body = Kept),
        (status = UNAUTHORIZED, body = ErrorBody),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn add_code(
    State(pods): State<Pods>,
    own: Own,
    Json(part): Json<CodePart>,
) -> Result<Json<Kept>, Failure> {
    let run = own.open(moments::now()?).await?;
    let _permit = own.open_requests.admit(own.run)?;
    let next = code::add(&run, &pods.conversations.code(), &pods.pool, &part)
        .await
        .map_err(|error| match error {
            AddCodeError::NoBuild => Failure::new(ErrorCode::NotAllowed, &error),
            AddCodeError::Unkept(error) => unkept(own.run, &error),
            AddCodeError::Failed(_) | AddCodeError::Database(_) => {
                Failure::new(ErrorCode::Internal, &error)
            }
        })?;
    Ok(Json(Kept { next }))
}

fn refusal(run: RunId, error: &AppendError) -> Failure {
    match error {
        AppendError::LongPath | AppendError::LongText => {
            Failure::new(ErrorCode::InvalidRequest, error)
        }
        AppendError::Unkept(error) => unkept(run, error),
    }
}

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
fn unkept(run: RunId, error: &JournalError) -> Failure {
    let code = match error {
        JournalError::Gap { .. } | JournalError::Other(_) | JournalError::Ended => {
            ErrorCode::InvalidRequest
        }
        JournalError::LongRun(_) | JournalError::FullDisk { .. } => {
            eprintln!("run {}: {error}", run.uuid());
            ErrorCode::ConversationFull
        }
        JournalError::Failed(_) => ErrorCode::Internal,
    };
    Failure::new(code, error)
}

/// Hand in the result of the run that asks, which ends it. The same result can come twice.
#[utoipa::path(
    post,
    path = "/run/result",
    tag = "runs",
    request_body = HandIn,
    responses(
        (status = NO_CONTENT, description = "It is saved"),
        (status = ACCEPTED, description = "Core is not done with all parts, so hand it in again"),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn hand_in(
    State(pods): State<Pods>,
    own: Own,
    Json(handed_in): Json<HandIn>,
) -> Result<StatusCode, Failure> {
    let handed_in = HandedIn::parse(handed_in)?;
    let _permit = own.admit()?;
    let Own {
        run, product, runs, ..
    } = &own;
    let squashed = runs
        .check_code(&pods.github, product, *run, &handed_in, moments::now()?)
        .await?;
    let squashed = match squashed {
        Squashed::Nothing => None,
        Squashed::Parts(parts) => Some(parts),
        Squashed::Unfinished => return Ok(StatusCode::ACCEPTED),
    };
    runs.hand_in(product, *run, &handed_in, squashed, moments::now()?)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

impl From<InvalidHandIn> for Failure {
    fn from(error: InvalidHandIn) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<InvalidQuestion> for Failure {
    fn from(error: InvalidQuestion) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl HandInError {
    const fn code(&self) -> ErrorCode {
        match self {
            Self::NotFound => ErrorCode::RunNotFound,
            Self::NotAllowed(_)
            | Self::NotAccepted(NotAccepted::NotYours | NotAccepted::MayNotAsk) => {
                ErrorCode::NotAllowed
            }
            Self::NotAccepted(NotAccepted::Ended) => ErrorCode::RunEnded,
            Self::NotAccepted(NotAccepted::WrongResult | NotAccepted::NothingNew)
            | Self::InvalidResult(_)
            | Self::NotPushed(_)
            | Self::OtherHistory(_)
            | Self::OtherParts
            | Self::Question(RunQuestionError::TooMany)
            | Self::InvalidPlan(
                InvalidPlan::UnknownCriterion(_)
                | InvalidPlan::UnknownPromise(_)
                | InvalidPlan::Empty
                | InvalidPlan::UnknownRepo(_)
                | InvalidPlan::Repeated(_)
                | InvalidPlan::Map(_)
                | InvalidPlan::UnknownIssue(_)
                | InvalidPlan::Circular,
            ) => ErrorCode::InvalidRequest,
            // `geo` tries again only when core failed.
            Self::UnknownImage
            | Self::NoAuthor
            | Self::NotSquashed
            | Self::InvalidPlan(InvalidPlan::Database(_))
            | Self::Question(RunQuestionError::Database(_))
            | Self::Database(_)
            | Self::GitHub(_)
            | Self::Silent(_) => ErrorCode::Internal,
        }
    }
}

impl From<HandInError> for Failure {
    fn from(error: HandInError) -> Self {
        Self::new(error.code(), &error)
    }
}

impl From<NotOpen> for Failure {
    fn from(error: NotOpen) -> Self {
        match error {
            NotOpen::Busy(busy) => busy.into(),
            NotOpen::Broken(_) | NotOpen::Late(_) => Self::new(ErrorCode::Internal, &error),
            NotOpen::Refused(refused) => refused.into(),
        }
    }
}

impl From<AssignmentError> for Failure {
    fn from(error: AssignmentError) -> Self {
        let code = match &error {
            AssignmentError::NotAtWork(error) => error.code(),
            AssignmentError::NoWork => ErrorCode::NotAllowed,
            AssignmentError::Unapproved => ErrorCode::NotReady,
            // `geo` tries again only when core failed.
            AssignmentError::NoAddress
            | AssignmentError::Outside(_)
            | AssignmentError::Map(_)
            | AssignmentError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
