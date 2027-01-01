//! What core asks, in words for a person.

use kernel::{
    approvals::Version,
    gates::{Approval, Gap, Unapproved},
    ids::{GoalId, IssueId, RunId},
    issues::Fault,
    products::ProductName,
    steps::Question,
};

use super::{Choice, store::SubjectColumn};
use crate::{issues::Saved, keys::Key as _};

pub(super) struct NewQuestion<'a> {
    pub(super) product: &'a ProductName,
    pub(super) about: About,
    pub(super) version: Version,
    pub(super) text: &'static str,
    pub(super) choices: Vec<Choice>,
}

#[derive(Clone, Copy)]
pub(super) enum About {
    Goal(GoalId),
    MapChange(IssueId),
    Merge(IssueId),
    Help {
        issue: IssueId,
        run: Option<RunId>,
    },
    FailedCheck {
        issue: IssueId,
        run: RunId,
    },
    /// The whole product.
    Pause,
}

pub(super) const CHECKS_ARE_WRONG: &str = "the checks are wrong";

const FAULTS: [(&str, Fault); 2] = [
    ("the change is wrong", Fault::Change),
    (CHECKS_ARE_WRONG, Fault::Checks),
];

pub(super) fn fault(choice: &Choice) -> sqlx::Result<Fault> {
    FAULTS
        .into_iter()
        .find_map(|(option, fault)| (option == choice.as_str()).then_some(fault))
        .ok_or_else(|| sqlx::Error::Decode("an answer blames nobody that core knows".into()))
}

impl About {
    pub(super) const fn subject(self) -> SubjectColumn {
        match self {
            Self::Goal(_) => SubjectColumn::Goal,
            Self::MapChange(_) => SubjectColumn::MapChange,
            Self::Merge(_) => SubjectColumn::Merge,
            Self::Help { .. } => SubjectColumn::Question,
            Self::FailedCheck { .. } => SubjectColumn::FailedCheck,
            Self::Pause => SubjectColumn::Pause,
        }
    }

    pub(super) const fn goal(self) -> Option<GoalId> {
        match self {
            Self::Goal(goal) => Some(goal),
            Self::MapChange(_)
            | Self::Merge(_)
            | Self::Help { .. }
            | Self::FailedCheck { .. }
            | Self::Pause => None,
        }
    }

    pub(super) const fn issue(self) -> Option<IssueId> {
        match self {
            Self::MapChange(issue)
            | Self::Merge(issue)
            | Self::Help { issue, .. }
            | Self::FailedCheck { issue, .. } => Some(issue),
            Self::Goal(_) | Self::Pause => None,
        }
    }

    pub(super) const fn run(self) -> Option<RunId> {
        match self {
            Self::Help { run, .. } => run,
            Self::FailedCheck { run, .. } => Some(run),
            Self::Goal(_) | Self::MapChange(_) | Self::Merge(_) | Self::Pause => None,
        }
    }
}

impl<'a> NewQuestion<'a> {
    pub(super) fn new(saved: &'a Saved, question: &Question) -> sqlx::Result<Self> {
        match question {
            Question::Approve(unapproved) => Self::approval(saved, unapproved),
            Question::Help(gap) => Ok(Self::help(saved, gap)),
            Question::WhoWasWrong(run) => Ok(Self::who_was_wrong(saved, *run)),
        }
    }

    pub(super) fn pause(product: &'a ProductName) -> Self {
        Self {
            product,
            about: About::Pause,
            version: Version::new("pause".to_owned()),
            text: "Should all new work and merges of this product stop?",
            choices: vec![Choice::yes(), Choice::no()],
        }
    }

    fn approval(saved: &'a Saved, unapproved: &Unapproved) -> sqlx::Result<Self> {
        let (about, text) = match unapproved.approval {
            // One yes to a goal serves all of its issues.
            Approval::Goal => (
                About::Goal(saved.goal.as_ref().ok_or(sqlx::Error::RowNotFound)?.id),
                "Do you want this goal as it is now?",
            ),
            Approval::MapChange => (
                About::MapChange(saved.id),
                "Can this issue change the map of the product?",
            ),
            Approval::Merge => (About::Merge(saved.id), "Can these commits go to main?"),
        };
        Ok(Self {
            product: &saved.product,
            about,
            version: unapproved.version.clone(),
            text,
            choices: vec![Choice::yes(), Choice::no()],
        })
    }

    fn who_was_wrong(saved: &'a Saved, run: RunId) -> Self {
        Self {
            product: &saved.product,
            about: About::FailedCheck {
                issue: saved.id,
                run,
            },
            version: Version::new(run.uuid().to_string()),
            text: "A hidden check failed. Who was wrong?",
            choices: FAULTS.map(|(option, _)| Choice::new(option)).to_vec(),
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
            about: About::Help {
                issue: saved.id,
                run,
            },
            version: Version::new(version),
            text,
            choices: vec![Choice::new(choice)],
        }
    }
}
