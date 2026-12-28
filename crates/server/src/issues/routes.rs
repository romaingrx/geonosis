use api::issues as wire;
use axum::{Json, Router, extract::Path, http::StatusCode, routing::get};
use kernel::issues::IssueState;

use super::store::{self, Issue};

pub(crate) fn routes() -> Router {
    Router::new().route("/issues/{number}", get(show))
}

async fn show(Path(number): Path<u32>) -> Result<Json<wire::Issue>, StatusCode> {
    store::find(number)
        .map(|issue| Json(issue.into()))
        .ok_or(StatusCode::NOT_FOUND)
}

impl From<Issue> for wire::Issue {
    fn from(issue: Issue) -> Self {
        Self {
            number: issue.number,
            title: issue.title,
            state: to_wire(issue.state),
        }
    }
}

fn to_wire(state: IssueState) -> wire::IssueState {
    match state {
        IssueState::Plan => wire::IssueState::Plan,
        IssueState::Build => wire::IssueState::Build,
        IssueState::Prove => wire::IssueState::Prove,
        IssueState::Ship => wire::IssueState::Ship,
        IssueState::Closed => wire::IssueState::Closed,
    }
}
