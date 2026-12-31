use std::collections::BTreeSet;

use api::goals::{Criterion, GoalText};
use kernel::characters::{is_blank, is_hidden};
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
    #[error("a goal has no control characters or hidden text")]
    HiddenCharacter,
    #[error("the criterion `{0}` is there twice")]
    Repeated(String),
}

impl Words {
    /// # Errors
    ///
    /// Returns an error when a part is missing, a person cannot see all of it, or two criteria have one id.
    pub fn parse(text: GoalText) -> Result<Self, InvalidWords> {
        let is_unusable = |criterion: &Criterion| {
            [&criterion.id, &criterion.text, &criterion.check]
                .into_iter()
                .any(|words| is_blank(words))
        };
        if is_blank(&text.outcome)
            || is_blank(&text.why)
            || text.criteria.is_empty()
            || text.criteria.iter().any(is_unusable)
        {
            return Err(InvalidWords::Incomplete);
        }
        let criteria = text
            .criteria
            .iter()
            .flat_map(|one| [&one.id, &one.text, &one.check]);
        if [&text.outcome, &text.why, &text.interface]
            .into_iter()
            .chain(criteria)
            .any(|words| words.contains(is_unseen))
        {
            return Err(InvalidWords::HiddenCharacter);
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

/// Unlike a title, these words can have several lines.
const fn is_unseen(character: char) -> bool {
    is_hidden(character) && !matches!(character, '\n' | '\t')
}
