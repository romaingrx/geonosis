use super::{Action, Resource, Role, roles::Scope};
use crate::ids::{AppId, IssueId, PersonId};

/// Who asks. A role is the one in the product of the resource, and None when they may not
/// know that the product exists.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Principal {
    Person {
        person: PersonId,
        role: Option<Role>,
    },
    /// An app that a person let act for them.
    Delegated {
        app: AppId,
        person: PersonId,
        role: Option<Role>,
    },
    /// An agent at work for a person.
    Run {
        person: PersonId,
        role: Option<Role>,
        /// None for a check of the running product.
        issue: Option<IssueId>,
    },
}

impl Principal {
    /// The person who asks, or for whom the app or the run works.
    #[must_use]
    pub const fn person(self) -> PersonId {
        match self {
            Self::Person { person, .. }
            | Self::Delegated { person, .. }
            | Self::Run { person, .. } => person,
        }
    }

    /// How far this action may reach. None when the product is hidden from them.
    pub(super) fn scope(self, action: Action) -> Option<Scope> {
        match self {
            Self::Person { role, .. } | Self::Delegated { role, .. } | Self::Run { role, .. } => {
                role.map(|role| role.scope(action))
            }
        }
    }

    /// Can only narrow the scope.
    pub(super) fn permits(self, action: Action, resource: &Resource) -> bool {
        match self {
            Self::Person { .. } => match action {
                Action::WriteGoal
                | Action::WriteIssue
                | Action::DropIssue
                | Action::WriteComment
                | Action::ResolveComment
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::WriteMessage { .. }
                | Action::MoveSetup { .. }
                | Action::ReleaseClaim { .. }
                | Action::AnswerDecision { .. } => true,
                Action::ClaimIssue | Action::RenewClaim | Action::HandInRun => false,
            },
            Self::Delegated { app, .. } => app == AppId::GEO && is_for_geo(action),
            Self::Run { issue, .. } => match action {
                Action::HandInRun => issue == resource.issue,
                Action::WriteGoal
                | Action::WriteIssue
                | Action::DropIssue
                | Action::WriteComment
                | Action::ResolveComment
                | Action::PauseProduct
                | Action::ResumeProduct
                | Action::ClaimIssue
                | Action::RenewClaim
                | Action::WriteMessage { .. }
                | Action::MoveSetup { .. }
                | Action::ReleaseClaim { .. }
                | Action::AnswerDecision { .. } => false,
            },
        }
    }
}

const fn is_for_geo(action: Action) -> bool {
    match action {
        Action::WriteGoal
        | Action::WriteIssue
        | Action::ClaimIssue
        | Action::RenewClaim
        | Action::ReleaseClaim { .. }
        | Action::HandInRun => true,
        Action::DropIssue
        | Action::WriteComment
        | Action::ResolveComment
        | Action::PauseProduct
        | Action::ResumeProduct
        | Action::WriteMessage { .. }
        | Action::MoveSetup { .. }
        | Action::AnswerDecision { .. } => false,
    }
}
