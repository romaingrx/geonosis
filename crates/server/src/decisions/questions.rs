//! What core asks, in words for a person.

use std::collections::BTreeSet;

use api::decisions::{Input, NewQuestion as Wire};
use kernel::{
    approvals::Version,
    characters::{is_blank, is_hidden, is_hidden_in_prose},
    gates::{Approval, Gap, Unapproved},
    ids::{GoalId, IssueId, RunId},
    issues::{Fault, Proving},
    products::ProductName,
    steps::Question,
};
use thiserror::Error;

use super::{Choice, NO, YES, store::SubjectColumn};
use crate::{issues::Saved, keys::Key as _};

pub(super) struct NewQuestion<'a> {
    pub(super) product: &'a ProductName,
    pub(super) about: About,
    pub(super) version: Version,
    pub(super) text: &'a str,
    pub(super) input: Input,
}

#[derive(Clone, Copy)]
pub(super) enum About {
    Goal(GoalId),
    MapChange(IssueId),
    Merge(IssueId),
    Question {
        issue: IssueId,
        asker: Asker,
    },
    FailedCheck {
        issue: IssueId,
        run: RunId,
    },
    /// The whole product.
    Pause,
}

#[derive(Clone, Copy)]
pub(super) enum Asker {
    Run(RunId),
    /// About a run that got nowhere, or about the whole issue.
    Core(Option<RunId>),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunQuestion {
    text: String,
    suggestions: Vec<String>,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum InvalidQuestion {
    #[error("a question and its suggestions cannot be empty")]
    Empty,
    #[error(
        "a question can have at most {} characters",
        RunQuestion::MAX_CHARACTERS
    )]
    Long,
    #[error(
        "a suggestion can have at most {} characters",
        RunQuestion::MAX_SUGGESTION_CHARACTERS
    )]
    LongSuggestion,
    #[error(
        "a question can have at most {} suggestions",
        RunQuestion::MAX_SUGGESTIONS
    )]
    ManySuggestions,
    #[error("a person cannot see all characters of this question or of a suggestion")]
    HiddenCharacter,
    #[error("the same suggestion comes twice")]
    Repeated,
}

impl RunQuestion {
    pub const MAX_CHARACTERS: usize = 2_000;
    pub const MAX_SUGGESTION_CHARACTERS: usize = 200;
    pub const MAX_SUGGESTIONS: usize = 10;
}

impl TryFrom<Wire> for RunQuestion {
    type Error = InvalidQuestion;

    fn try_from(asked: Wire) -> Result<Self, InvalidQuestion> {
        let Wire {
            question,
            suggestions,
        } = asked;
        if is_blank(&question) || suggestions.iter().any(|one| is_blank(one)) {
            return Err(InvalidQuestion::Empty);
        }
        if question.contains(is_hidden_in_prose)
            || suggestions.iter().any(|one| one.contains(is_hidden))
        {
            return Err(InvalidQuestion::HiddenCharacter);
        }
        if suggestions.len() > Self::MAX_SUGGESTIONS {
            return Err(InvalidQuestion::ManySuggestions);
        }
        if question.chars().count() > Self::MAX_CHARACTERS {
            return Err(InvalidQuestion::Long);
        }
        if suggestions
            .iter()
            .any(|one| one.chars().count() > Self::MAX_SUGGESTION_CHARACTERS)
        {
            return Err(InvalidQuestion::LongSuggestion);
        }
        if suggestions.iter().collect::<BTreeSet<_>>().len() < suggestions.len() {
            return Err(InvalidQuestion::Repeated);
        }
        Ok(Self {
            text: question,
            suggestions,
        })
    }
}

fn pick(options: &[&str]) -> Input {
    Input::Pick {
        options: options.iter().map(|&option| option.to_owned()).collect(),
    }
}

pub(super) fn takes(input: &Input, choice: &Choice) -> bool {
    match input {
        Input::Pick { options } => options.iter().any(|option| option == choice.as_str()),
        Input::Write { .. } => true,
    }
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
            Self::Question { .. } => SubjectColumn::Question,
            Self::FailedCheck { .. } => SubjectColumn::FailedCheck,
            Self::Pause => SubjectColumn::Pause,
        }
    }

    pub(super) const fn goal(self) -> Option<GoalId> {
        match self {
            Self::Goal(goal) => Some(goal),
            Self::MapChange(_)
            | Self::Merge(_)
            | Self::Question { .. }
            | Self::FailedCheck { .. }
            | Self::Pause => None,
        }
    }

    pub(super) const fn issue(self) -> Option<IssueId> {
        match self {
            Self::MapChange(issue)
            | Self::Merge(issue)
            | Self::Question { issue, .. }
            | Self::FailedCheck { issue, .. } => Some(issue),
            Self::Goal(_) | Self::Pause => None,
        }
    }

    pub(super) const fn run(self) -> Option<RunId> {
        match self {
            Self::Question { asker, .. } => match asker {
                Asker::Run(run) => Some(run),
                Asker::Core(run) => run,
            },
            Self::FailedCheck { run, .. } => Some(run),
            Self::Goal(_) | Self::MapChange(_) | Self::Merge(_) | Self::Pause => None,
        }
    }

    pub(super) const fn is_from_run(self) -> bool {
        matches!(
            self,
            Self::Question {
                asker: Asker::Run(_),
                ..
            }
        )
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
            input: pick(&[YES, NO]),
        }
    }

    pub(super) fn from_run(
        product: &'a ProductName,
        issue: IssueId,
        run: RunId,
        asked: &'a RunQuestion,
    ) -> Self {
        Self {
            product,
            about: About::Question {
                issue,
                asker: Asker::Run(run),
            },
            version: Version::new(run.uuid().to_string()),
            text: &asked.text,
            input: Input::Write {
                suggestions: asked.suggestions.clone(),
            },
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
            Approval::Merge => (
                About::Merge(saved.id),
                match saved.issue.proving {
                    Proving::HiddenChecks => "Can these commits go to main?",
                    Proving::RepoChecks { .. } => {
                        "Can these commits go to main? No hidden checks ran. The checks of the repo \
                         run before they land."
                    }
                },
            ),
        };
        Ok(Self {
            product: &saved.product,
            about,
            version: unapproved.version.clone(),
            text,
            input: pick(&[YES, NO]),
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
            input: pick(&FAULTS.map(|(option, _)| option)),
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
            about: About::Question {
                issue: saved.id,
                asker: Asker::Core(run),
            },
            version: Version::new(version),
            text,
            input: pick(&[choice]),
        }
    }
}
