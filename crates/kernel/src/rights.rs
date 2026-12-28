use thiserror::Error;

use crate::ids::IssueId;

/// What a person may do in one product.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Level {
    Member,
    Admin,
}

/// How a request came in. It can only make the rights of a person smaller.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Way {
    Web,
    Geo,
    Run {
        /// None for a check of the running product.
        issue: Option<IssueId>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Permission {
    WriteGoal,
    /// Changes the words of a criterion that keeps its approval.
    RewordGoal,
    WriteIssue,
    DropIssue,
    /// Also lets the product go on.
    Pause,
    /// Also keeps a claim.
    Claim,
    Release,
    HandIn,
    Answer,
    AnswerForAnother,
}

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum Denied {
    /// Whoever asks must not learn that the object exists.
    #[error("you have no access to this product")]
    Hidden,
    #[error("you may not do this")]
    Refused,
}

struct Rule {
    web: bool,
    geo: bool,
    run: bool,
    level: Level,
}

impl Permission {
    const fn rule(self) -> Rule {
        let (web, geo, run, level) = match self {
            Self::WriteGoal | Self::WriteIssue | Self::Release => {
                (true, true, false, Level::Member)
            }
            Self::RewordGoal | Self::DropIssue | Self::Pause | Self::Answer => {
                (true, false, false, Level::Member)
            }
            Self::Claim => (false, true, false, Level::Member),
            Self::HandIn => (false, true, true, Level::Member),
            Self::AnswerForAnother => (true, false, false, Level::Admin),
        };
        Rule {
            web,
            geo,
            run,
            level,
        }
    }

    /// Whether a request may do this to an issue, or to the product itself without one.
    ///
    /// # Errors
    ///
    /// Returns an error when the way in, the level or the issue does not allow it.
    pub fn check(
        self,
        way: Way,
        level: Option<Level>,
        issue: Option<IssueId>,
    ) -> Result<(), Denied> {
        let level = level.ok_or(Denied::Hidden)?;
        let rule = self.rule();
        let is_open = match way {
            Way::Web => rule.web,
            Way::Geo => rule.geo,
            Way::Run { issue: own } => rule.run && own == issue,
        };
        if is_open && level >= rule.level {
            Ok(())
        } else {
            Err(Denied::Refused)
        }
    }
}
