use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// The permanent name of a product: small letters, digits and single hyphens.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(transparent)]
#[schema(min_length = 1, max_length = 60, pattern = "^[a-z0-9]+(-[a-z0-9]+)*$")]
pub struct ProductName(pub String);
