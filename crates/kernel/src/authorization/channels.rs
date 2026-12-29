use super::{Action, Resource};
use crate::ids::IssueId;

/// How a request came in. It can only narrow what the role allows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Channel {
    Web,
    Geo,
    Run {
        /// None for a check of the running product.
        issue: Option<IssueId>,
    },
}

impl Channel {
    pub(super) fn permits(self, action: Action, resource: &Resource) -> bool {
        match self {
            Self::Web => match action {
                Action::WriteGoal
                | Action::RewordGoal
                | Action::WriteIssue
                | Action::DropIssue
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::ReleaseClaim { .. }
                | Action::AnswerDecision { .. } => true,
                Action::ClaimIssue | Action::RenewClaim | Action::HandInRun => false,
            },
            Self::Geo => match action {
                Action::WriteGoal
                | Action::WriteIssue
                | Action::ClaimIssue
                | Action::RenewClaim
                | Action::ReleaseClaim { .. }
                | Action::HandInRun => true,
                Action::RewordGoal
                | Action::DropIssue
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::AnswerDecision { .. } => false,
            },
            Self::Run { issue } => match action {
                Action::HandInRun => issue == resource.issue,
                Action::WriteGoal
                | Action::RewordGoal
                | Action::WriteIssue
                | Action::DropIssue
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::ClaimIssue
                | Action::RenewClaim
                | Action::ReleaseClaim { .. }
                | Action::AnswerDecision { .. } => false,
            },
        }
    }
}
