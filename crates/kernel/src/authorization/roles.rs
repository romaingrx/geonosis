use super::Action;

/// What a person is in one product.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Role {
    Member,
    Admin,
}

pub(super) enum Scope {
    /// Only what is their own.
    Own,
    Any,
}

impl Role {
    pub(super) const fn scope(self, action: Action) -> Scope {
        match (self, action) {
            (
                Self::Member | Self::Admin,
                Action::ReleaseClaim { .. } | Action::MoveSetup { .. },
            )
            | (Self::Member, Action::WriteMessage { .. } | Action::AnswerDecision { .. }) => {
                Scope::Own
            }
            (Self::Admin, Action::WriteMessage { .. } | Action::AnswerDecision { .. })
            | (
                Self::Member | Self::Admin,
                Action::WriteGoal
                | Action::WriteIssue
                | Action::DropIssue
                | Action::WriteComment
                | Action::ResolveComment
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::ClaimIssue
                | Action::RenewClaim
                | Action::HandInRun,
            ) => Scope::Any,
        }
    }
}
