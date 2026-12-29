use std::collections::BTreeSet;

use api::goals::{Criterion, GoalText};
use thiserror::Error;

/// The words of a goal that is whole.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Words(GoalText);

#[derive(Clone, Debug, Error, PartialEq, Eq)]
pub enum InvalidWords {
    #[error(
        "a goal needs an outcome, a reason and criteria, and each criterion needs a text and a way to check it"
    )]
    Incomplete,
    #[error("the criterion `{0}` is there twice")]
    Repeated(String),
}

impl Words {
    /// # Errors
    ///
    /// Returns an error when a part is missing, or two criteria have one id.
    pub fn parse(text: GoalText) -> Result<Self, InvalidWords> {
        let is_blank = |words: &String| words.trim().is_empty();
        let is_unusable = |criterion: &Criterion| {
            [&criterion.id, &criterion.text, &criterion.check]
                .into_iter()
                .any(is_blank)
        };
        if is_blank(&text.outcome)
            || is_blank(&text.why)
            || text.criteria.is_empty()
            || text.criteria.iter().any(is_unusable)
        {
            return Err(InvalidWords::Incomplete);
        }
        let mut seen = BTreeSet::new();
        match text.criteria.iter().find(|one| !seen.insert(&one.id)) {
            Some(repeated) => Err(InvalidWords::Repeated(repeated.id.clone())),
            None => Ok(Self(text)),
        }
    }

    pub(super) const fn text(&self) -> &GoalText {
        &self.0
    }

    pub(super) fn into_text(self) -> GoalText {
        self.0
    }
}
