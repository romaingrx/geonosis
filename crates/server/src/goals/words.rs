use std::collections::BTreeSet;

use api::goals::GoalText;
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
    #[error("{0} has a character that a person cannot see")]
    Hidden(&'static str),
    #[error("the criterion `{0}` is there twice")]
    Repeated(String),
}

impl Words {
    /// # Errors
    ///
    /// Returns an error when a part is missing, a person cannot see all of it, or two criteria have one id.
    pub fn parse(text: GoalText) -> Result<Self, InvalidWords> {
        let criteria = text.criteria.iter().flat_map(|criterion| {
            [
                ("the id of a criterion", &criterion.id),
                ("the text of a criterion", &criterion.text),
                ("the check of a criterion", &criterion.check),
            ]
        });
        let needed = [("the outcome", &text.outcome), ("the reason", &text.why)]
            .into_iter()
            .chain(criteria);
        let hidden = needed
            .clone()
            .chain([("the interface", &text.interface)])
            .find(|(_, words)| words.contains(is_unseen));
        if let Some((field, _)) = hidden {
            return Err(InvalidWords::Hidden(field));
        }
        if text.criteria.is_empty() || needed.into_iter().any(|(_, words)| is_blank(words)) {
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

/// Unlike a title, these words can have several lines.
const fn is_unseen(character: char) -> bool {
    is_hidden(character) && !matches!(character, '\n' | '\t')
}
