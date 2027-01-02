use std::error::Error;

use api::{
    documents::{self as wire, Content},
    errors::{ErrorBody, ErrorCode},
    times::Timestamp,
};
use axum::{Router, routing::get};
use kernel::ids::DocumentId;
use utoipa::OpenApi;
use uuid::Uuid;

use crate::{
    documents::{DocumentError, Documents, Kind, Listed, SaveError, VersionNumber},
    goals::Words,
    http::{Failure, Json, Path, UsualErrors},
    issues::{Description, InvalidDescription},
    keys::Key as _,
    state::{Depends, People},
};

#[derive(OpenApi)]
#[openapi(paths(list_versions, get_version, save_version))]
pub(crate) struct Contract;

pub(crate) fn routes() -> Router<People> {
    Router::new()
        .route(
            "/documents/{id}/versions",
            get(list_versions).post(save_version),
        )
        .route("/documents/{id}/versions/{number}", get(get_version))
}

/// List every version of a document, from new to old.
#[utoipa::path(
    get,
    path = "/documents/{id}/versions",
    tag = "documents",
    params(("id" = Uuid, Path)),
    responses(
        (status = OK, body = wire::Versions),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn list_versions(
    Depends(documents): Depends<Documents>,
    Path(id): Path<Uuid>,
) -> Result<Json<wire::Versions>, Failure> {
    let versions = documents.versions(DocumentId::from_uuid(id)).await?;
    Ok(Json(wire::Versions {
        items: versions.into_iter().map(Into::into).collect(),
    }))
}

/// Read one version of a document.
#[utoipa::path(
    get,
    path = "/documents/{id}/versions/{number}",
    tag = "documents",
    params(("id" = Uuid, Path), ("number" = i32, Path, minimum = 1)),
    responses(
        (status = OK, body = wire::Version),
        (status = NOT_FOUND, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn get_version(
    Depends(documents): Depends<Documents>,
    Path((id, number)): Path<(Uuid, i32)>,
) -> Result<Json<wire::Version>, Failure> {
    let number = VersionNumber::new(number);
    let stored = documents.version(DocumentId::from_uuid(id), number).await?;
    Ok(Json(wire::Version {
        content: content(stored.kind, stored.content)?,
        info: stored.info.into(),
    }))
}

fn content(kind: Kind, saved: serde_json::Value) -> Result<Content, DocumentError> {
    let content = match kind {
        Kind::Goal => serde_json::from_value(saved).map(Content::Goal),
        Kind::Description => serde_json::from_value(saved).map(Content::Description),
    };
    content.map_err(|error| sqlx::Error::Decode(error.into()).into())
}

/// Save a new version of a document. The same content again makes none.
#[utoipa::path(
    post,
    path = "/documents/{id}/versions",
    tag = "documents",
    params(("id" = Uuid, Path)),
    request_body = wire::NewVersion,
    responses(
        (status = OK, body = wire::SavedVersion),
        (status = FORBIDDEN, body = ErrorBody),
        (status = NOT_FOUND, body = ErrorBody),
        (status = CONFLICT, body = ErrorBody),
        UsualErrors,
    ),
)]
async fn save_version(
    Depends(documents): Depends<Documents>,
    Path(id): Path<Uuid>,
    Json(new): Json<wire::NewVersion>,
) -> Result<Json<wire::SavedVersion>, Failure> {
    let (id, read) = (DocumentId::from_uuid(id), VersionNumber::new(new.read));
    let saved = match new.content {
        Content::Goal(text) => documents.save(id, read, &Words::parse(text)?).await?,
        Content::Description(text) => documents.save(id, read, &Description::parse(text)?).await?,
    };
    Ok(Json(wire::SavedVersion {
        number: saved.get(),
    }))
}

impl From<Listed> for wire::VersionInfo {
    fn from(listed: Listed) -> Self {
        Self {
            number: listed.number.get(),
            by: listed.by.as_str().to_owned(),
            at: Timestamp(listed.at),
        }
    }
}

impl From<DocumentError> for Failure {
    fn from(error: DocumentError) -> Self {
        let code = match error {
            DocumentError::NotFound => ErrorCode::DocumentNotFound,
            DocumentError::NotAllowed(_) => ErrorCode::NotAllowed,
            DocumentError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}

impl From<InvalidDescription> for Failure {
    fn from(error: InvalidDescription) -> Self {
        Self::new(ErrorCode::InvalidRequest, &error)
    }
}

impl<E: Error> From<SaveError<E>> for Failure {
    fn from(error: SaveError<E>) -> Self {
        let code = match error {
            SaveError::NotFound => ErrorCode::DocumentNotFound,
            SaveError::Refused(_) => ErrorCode::InvalidRequest,
            SaveError::NotAllowed(_) => ErrorCode::NotAllowed,
            SaveError::Outdated { .. } => ErrorCode::Outdated,
            SaveError::Database(_) => ErrorCode::Internal,
        };
        Self::new(code, &error)
    }
}
