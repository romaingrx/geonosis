use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// The body of every error that the API returns.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ErrorBody {
    pub code: ErrorCode,
    /// One sentence for a person.
    pub message: String,
}

/// What went wrong. A code never changes its meaning.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    /// The path or the body does not match the contract.
    InvalidRequest,
    InvalidTitle,
    /// The API has nothing at this path.
    UnknownPath,
    MethodNotAllowed,
    IssueNotFound,
    /// The server failed. The request was not wrong.
    Internal,
}
