//! What core asks, in words for a person.

use kernel::{
    approvals::Version,
    gates::{Approval, Gap, Unapproved},
    ids::{GoalId, IssueId, RunId},
    products::ProductName,
    steps::Question,
};

use super::{Choice, store::SubjectColumn};
use crate::{issues::Saved, keys::Key as _};

pub(super) struct NewQuestion<'a> {
    pub(super) product: &'a ProductName,
    pub(super) subject: SubjectColumn,
    pub(super) goal: Option<GoalId>,
    pub(super) issue: Option<IssueId>,
    pub(super) run: Option<RunId>,
    pub(super) version: Version,
    pub(super) text: &'static str,
    pub(super) choices: Vec<Choice>,
}

impl<'a> NewQuestion<'a> {
    pub(super) fn about(saved: &'a Saved, question: &Question) -> Self {
        match question {
            Question::Approve(unapproved) => Self::approval(saved, unapproved),
            Question::Help(gap) => Self::help(saved, gap),
        }
    }

    pub(super) fn pause(product: &'a ProductName) -> Self {
        Self {
            product,
            subject: SubjectColumn::Pause,
            goal: None,
            issue: None,
            run: None,
            version: Version::new("pause".to_owned()),
            text: "Should all new work and merges of this product stop?",
            choices: vec![Choice::yes(), Choice::no()],
        }
    }

    fn approval(saved: &'a Saved, unapproved: &Unapproved) -> Self {
        // One yes to a goal serves all of its issues.
        let (subject, goal, issue, text) = match unapproved.approval {
            Approval::Goal => (
                SubjectColumn::Goal,
                saved.goal,
                None,
                "Do you want this goal as it is now?",
            ),
            Approval::MapChange => (
                SubjectColumn::MapChange,
                None,
                Some(saved.id),
                "Can this issue change the map of the product?",
            ),
            Approval::Merge => (
                SubjectColumn::Merge,
                None,
                Some(saved.id),
                "Can these commits go to main?",
            ),
        };
        Self {
            product: &saved.product,
            subject,
            goal,
            issue,
            run: None,
            version: unapproved.version.clone(),
            text,
            choices: vec![Choice::yes(), Choice::no()],
        }
    }

    fn help(saved: &'a Saved, gap: &Gap) -> Self {
        let (run, version, text, choice) = match gap {
            Gap::Failed(run) | Gap::Stuck(run) | Gap::MapUnchanged(run) | Gap::Open(run) => (
                Some(*run),
                run.uuid().to_string(),
                "The factory cannot solve alone what stopped this run. Should it try again?",
                "try again",
            ),
            Gap::TooManyAttempts
            | Gap::Blocked(_)
            | Gap::NothingPlanned
            | Gap::Unapproved(_)
            | Gap::Outdated
            | Gap::Missing(_)
            | Gap::UnknownMain(_)
            | Gap::Busy(_) => (
                None,
                format!("attempt {}", saved.issue.attempt),
                "This issue went back too often. Should the factory go on?",
                "go on",
            ),
        };
        Self {
            product: &saved.product,
            subject: SubjectColumn::Question,
            goal: None,
            issue: Some(saved.id),
            run,
            version: Version::new(version),
            text,
            choices: vec![Choice::new(choice)],
        }
    }
}
