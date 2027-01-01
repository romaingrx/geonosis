//! Which open questions still wait for a person.

use kernel::gates::Unapproved;

use super::store::{AskedRow, SubjectColumn};

/// The answers that an issue can still use.
pub(crate) enum Needed {
    /// It is closed.
    Nothing,
    /// An answer about a run, and a yes to each of these.
    HelpAnd(Vec<Unapproved>),
}

impl Needed {
    /// Whether the question is open and its answer still counts.
    pub(super) fn includes(&self, row: &AskedRow) -> bool {
        let Self::HelpAnd(approvals) = self else {
            return false;
        };
        if row.answer.is_some() {
            return false;
        }
        let is_wanted = || {
            approvals.iter().any(|wanted| {
                SubjectColumn::from(wanted.approval) == row.subject
                    && wanted.version.as_str() == row.version
                    && wanted.owners.contains(&row.asked_id.into())
            })
        };
        match row.subject {
            SubjectColumn::Goal | SubjectColumn::MapChange | SubjectColumn::Merge => is_wanted(),
            SubjectColumn::Access
            | SubjectColumn::Question
            | SubjectColumn::FailedCheck
            | SubjectColumn::Pause
            | SubjectColumn::Trust => true,
        }
    }
}
