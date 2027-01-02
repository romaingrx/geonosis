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
    InvalidProduct,
    /// The API has nothing at this path.
    UnknownPath,
    MethodNotAllowed,
    IssueNotFound,
    GoalNotFound,
    DecisionNotFound,
    CommentNotFound,
    DocumentNotFound,
    MessageNotFound,
    RunNotFound,
    MapNotFound,
    /// The code host does not give this code, and trying again does not help.
    CodeNotFound,
    /// Core has nothing of the conversation of this run.
    ConversationNotFound,
    /// The token does not say who asks, or not any more.
    UnknownToken,
    /// Nobody is signed in on this browser, or not any more.
    NotSignedIn,
    /// The caller may not do this. Only a person on the web page can approve.
    NotAllowed,
    /// It changed after the caller read it.
    Outdated,
    /// Somebody else is building this issue.
    AlreadyClaimed,
    /// A pause or an open question stops new work.
    OnHold,
    /// The issue is not in a state that allows this.
    NotReady,
    /// The run has ended, so it can hand in nothing.
    RunEnded,
    /// The code host did not answer.
    CodeHostFailed,
    /// Core takes no more of the conversation or the code of this run.
    ConversationFull,
    /// The server failed. The request was not wrong.
    Internal,
}
