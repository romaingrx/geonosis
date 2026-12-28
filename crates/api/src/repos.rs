use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// A repo on the code host, as `owner/name`.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(transparent)]
#[schema(pattern = "^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")]
pub struct RepoName(pub String);
