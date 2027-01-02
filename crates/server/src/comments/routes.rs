use api::{
    comments as wire,
    errors::{ErrorBody, ErrorCode},
};
use axum::{
    Router,
    http::StatusCode,
    routing::{get, post},
};
use kernel::{
    comments::{InvalidQuote, InvalidRemark, Remark},
    ids::{CommentId, DocumentId},
};
use utoipa::OpenApi;
use uuid::Uuid;

use super::{CommentError, Comments, NamedPart, State, parts::NamedWords};
use crate::{
    http::{Failure, Json, Path, UsualErrors},
    keys::Key as _,
    numbers::IssueNumber,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(
    write_comment,
    list_document_comments,
    write_document_comment,
    reply_to_comment,
    resolve_comment,
    reopen_comment,
))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route("/issues/{number}/comments", post(write_comment))
        .route(
            "/documents/{id}/comments",
            get(list_document_comments).post(write_document_comment),
        )
        .route("/comments/{id}/replies", post(reply_to_comment))
        .route("/comments/{id}/resolve", post(resolve_comment))
        .route("/comments/{id}/reopen", post(reopen_comment))
}

/// Comment on one part of an issue. The next agents that may read the part read it too.
#[utoipa::path(
    post,
    path = "/issues/{number}/comments",
    tag = "comments",
    params(("number" = i32, Path, minimum = 1)),
    request_body = wire::NewComment,
    responses(
        (status = CREATED, body = wire::Comment),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn write_comment(
    Depends(comments): Depends<Comments>,
    Path(number): Path<IssueNumber>,
    Json(new): Json<wire::NewComment>,
) -> Result<(StatusCode, Json<wire::Comment>), Failure> {
    let remark = Remark::parse(&new.text)?;
    let about = NamedPart::parse(new.about)?;
    let comment = comments.write(number, &about, &remark).await?;
    Ok((StatusCode::CREATED, Json(comment.into())))
}

/// List the comments on the words of a document, from old to new.
#[utoipa::path(
    get,
    path = "/documents/{id}/comments",
    tag = "comments",
    params(("id" = Uuid, Path)),
    responses(
        (status = OK, body = wire::Comments),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn list_document_comments(
    Depends(comments): Depends<Comments>,
    Path(id): Path<Uuid>,
) -> Result<Json<wire::Comments>, Failure> {
    let comments = comments.of_document(DocumentId::from_uuid(id)).await?;
    Ok(Json(wire::Comments {
        items: comments.into_iter().map(Into::into).collect(),
    }))
}

/// Comment on some words of a document. The next agents that may read the document read it
/// too.
#[utoipa::path(
    post,
    path = "/documents/{id}/comments",
    tag = "comments",
    params(("id" = Uuid, Path)),
    request_body = wire::NewDocumentComment,
    responses(
        (status = CREATED, body = wire::Comment),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn write_document_comment(
    Depends(comments): Depends<Comments>,
    Path(id): Path<Uuid>,
    Json(new): Json<wire::NewDocumentComment>,
) -> Result<(StatusCode, Json<wire::Comment>), Failure> {
    let remark = Remark::parse(&new.text)?;
    let words = NamedWords::parse(new.version, new.field, new.quote)?;
    let comment = comments
        .write_on(DocumentId::from_uuid(id), &words, &remark)
        .await?;
    Ok((StatusCode::CREATED, Json(comment.into())))
}

/// Reply to a comment. The same call can resolve it.
#[utoipa::path(
    post,
    path = "/comments/{id}/replies",
    tag = "comments",
    params(("id" = Uuid, Path)),
    request_body = wire::NewReply,
    responses(
        (status = CREATED, body = wire::CommentReply),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn reply_to_comment(
    Depends(comments): Depends<Comments>,
    Path(id): Path<Uuid>,
    Json(new): Json<wire::NewReply>,
) -> Result<(StatusCode, Json<wire::CommentReply>), Failure> {
    let remark = Remark::parse(&new.text)?;
    let then = if new.resolve {
        State::Resolved
    } else {
        State::Open
    };
    let reply = comments
        .reply(CommentId::from_uuid(id), &remark, then)
        .await?;
    Ok((StatusCode::CREATED, Json(reply.into())))
}

/// Resolve a comment, so that no later agent reads it.
#[utoipa::path(
    post,
    path = "/comments/{id}/resolve",
    tag = "comments",
    params(("id" = Uuid, Path)),
    responses(
        (status = NO_CONTENT),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn resolve_comment(
    Depends(comments): Depends<Comments>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Failure> {
    comments
        .set(CommentId::from_uuid(id), State::Resolved)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Open a resolved comment again, so that the next agents read it.
#[utoipa::path(
    post,
    path = "/comments/{id}/reopen",
    tag = "comments",
    params(("id" = Uuid, Path)),
    responses(
        (status = NO_CONTENT),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn reopen_comment(
    Depends(comments): Depends<Comments>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Failure> {
    comments.set(CommentId::from_uuid(id), State::Open).await?;
    Ok(StatusCode::NO_CONTENT)
}

impl From<InvalidRemark> for Failure {
    fn from(error: InvalidRemark) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<InvalidQuote> for Failure {
    fn from(error: InvalidQuote) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl From<CommentError> for Failure {
    fn from(error: CommentError) -> Self {
        let code = match error {
            CommentError::UnknownIssue(_) => ErrorCode::IssueNotFound,
            CommentError::UnknownDocument => ErrorCode::DocumentNotFound,
            CommentError::NotFound => ErrorCode::CommentNotFound,
            CommentError::NotAllowed(_) => ErrorCode::NotAllowed,
            CommentError::Outdated => ErrorCode::Outdated,
            CommentError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
