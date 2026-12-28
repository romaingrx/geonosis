//! Turns the types of the kernel into those of the API, when several subjects need them.

use api::issues as wire;
use kernel::issues::IssueState;

pub(crate) const fn issue_state(state: IssueState) -> wire::IssueState {
    match state {
        IssueState::Plan => wire::IssueState::Plan,
        IssueState::Build => wire::IssueState::Build,
        IssueState::Prove => wire::IssueState::Prove,
        IssueState::Ship => wire::IssueState::Ship,
        IssueState::Closed => wire::IssueState::Closed,
    }
}
