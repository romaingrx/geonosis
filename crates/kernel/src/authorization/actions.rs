use super::Principal;
use crate::ids::PersonId;

/// What someone wants to do, with the people whose own thing it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Action {
    WriteGoal,
    WriteIssue,
    DropIssue,
    WriteComment,
    ResolveComment,
    /// Steers the agent of a run.
    WriteMessage {
        issue_owner: PersonId,
    },
    /// Gives the next runs of an issue the newest agents.
    MoveSetup {
        issue_owner: PersonId,
    },
    PauseProduct,
    ResumeProduct,
    ClaimIssue,
    RenewClaim,
    ReleaseClaim {
        /// None when nobody holds it.
        holder: Option<PersonId>,
        issue_owner: PersonId,
    },
    HandInRun,
    AnswerDecision {
        /// None when the question is for everybody.
        asked: Option<PersonId>,
    },
}

impl Action {
    pub(super) fn is_own(self, principal: Principal) -> bool {
        let person = principal.person();
        match self {
            Self::ReleaseClaim {
                holder,
                issue_owner,
            } => holder.is_none_or(|holder| holder == person) || issue_owner == person,
            Self::WriteMessage { issue_owner } | Self::MoveSetup { issue_owner } => {
                issue_owner == person
            }
            Self::AnswerDecision { asked } => asked.is_none_or(|asked| asked == person),
            Self::WriteGoal
            | Self::WriteIssue
            | Self::DropIssue
            | Self::WriteComment
            | Self::ResolveComment
            | Self::PauseProduct
            | Self::ResumeProduct
            | Self::ClaimIssue
            | Self::RenewClaim
            | Self::HandInRun => false,
        }
    }
}
