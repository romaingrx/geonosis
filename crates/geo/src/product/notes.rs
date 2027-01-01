//! What became of the questions of a check. Its own end does not say it, because a check can
//! expect that the product refuses something, and can stop a question that takes too long.

use std::{
    collections::BTreeMap,
    fs::{self, File, OpenOptions},
    io::{self, Write as _},
    path::Path,
};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

/// Why a question has no answer of the product.
#[derive(Clone, Debug, Deserialize, Error, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum NoAnswer {
    #[error("the product crashed")]
    Crashed,
    #[error("the product took too long")]
    TookTooLong,
    #[error("the question or its answer cannot be passed on: {reason}")]
    Refused { reason: String },
    #[error("no answer from the pod of the product: {reason}")]
    Unreachable { reason: String },
    #[error("the check cannot ask this: {reason}")]
    Unasked { reason: String },
    #[error("the check did not wait for the answer")]
    Abandoned,
}

#[derive(Debug, Error)]
pub enum NotesError {
    #[error("cannot use the notes")]
    Io(#[from] io::Error),
    #[error("nobody can read the notes")]
    Unreadable(#[from] serde_json::Error),
    #[error("the check never asked the product")]
    Empty,
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum Note {
    Asked { question: Uuid },
    Answered { question: Uuid },
    Unanswered { question: Uuid, why: NoAnswer },
}

pub(super) struct Asked {
    notes: File,
    question: Uuid,
}

impl Asked {
    pub(super) fn note(notes: &Path) -> Result<Self, NotesError> {
        let mut asked = Self {
            notes: OpenOptions::new().append(true).open(notes)?,
            question: Uuid::new_v4(),
        };
        let question = asked.question;
        asked.add(&Note::Asked { question })?;
        Ok(asked)
    }

    pub(super) fn ended(mut self, why: Option<NoAnswer>) -> Result<(), NotesError> {
        let question = self.question;
        self.add(&match why {
            None => Note::Answered { question },
            Some(why) => Note::Unanswered { question, why },
        })
    }

    /// In one call, because a check can ask several questions at once.
    fn add(&mut self, note: &Note) -> Result<(), NotesError> {
        let line = format!("{}\n", serde_json::to_string(note)?);
        Ok(self.notes.write_all(line.as_bytes())?)
    }
}

/// Every question without an answer.
///
/// # Errors
///
/// Returns an error when the notes are gone, damaged or empty.
pub fn unanswered(notes: &Path) -> Result<Vec<NoAnswer>, NotesError> {
    let notes = fs::read_to_string(notes)?;
    if notes.is_empty() {
        return Err(NotesError::Empty);
    }
    let mut open = BTreeMap::new();
    for line in notes.lines() {
        match serde_json::from_str(line)? {
            Note::Asked { question } => open.insert(question, NoAnswer::Abandoned),
            Note::Answered { question } => open.remove(&question),
            Note::Unanswered { question, why } => open.insert(question, why),
        };
    }
    Ok(open.into_values().collect())
}
