//! What people say about parts of an issue.

mod parts;
mod routes;
mod service;
mod store;

use api::{
    comments::{self as wire, CommentPart},
    times::Timestamp,
};
use kernel::{comments::Part, ids::CommentId};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

pub use self::service::{CommentError, Comments};
pub(crate) use self::{
    parts::{NamedPart, Parts},
    routes::{Contract, routes},
    store::{of_issue, open},
};
use crate::{
    history::{Message, Subject},
    keys::Key as _,
    people::Login,
};

#[derive(Clone)]
pub(crate) struct Comment {
    pub(crate) id: CommentId,
    pub(crate) about: CommentPart,
    /// What the part said then. A change of the map is JSON.
    pub(crate) words: String,
    pub(crate) text: String,
    by: Login,
    at: OffsetDateTime,
    is_open: bool,
}

/// The row of the comment says what it is about, and holds every word.
#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum CommentFact {
    #[serde(rename = "comment.written")]
    Written,
    #[serde(rename = "comment.resolved")]
    Resolved,
}

impl Subject for CommentId {
    type Fact = CommentFact;

    const KIND: &'static str = "comment";
    const VERSION: i32 = 1;

    fn id(self) -> String {
        self.uuid().to_string()
    }

    fn told(fact: &CommentFact) -> Option<Message> {
        match fact {
            CommentFact::Written | CommentFact::Resolved => None,
        }
    }
}

impl Comment {
    pub(crate) const fn part(&self) -> Part {
        match self.about {
            CommentPart::Cover { .. } => Part::Cover,
            CommentPart::MapChange { .. } => Part::MapChange,
            CommentPart::RunPassage { .. } => Part::RunPassage,
        }
    }
}

impl From<Comment> for wire::Comment {
    fn from(comment: Comment) -> Self {
        Self {
            id: comment.id.uuid(),
            about: comment.about,
            words: comment.words,
            text: comment.text,
            by: comment.by.as_str().to_owned(),
            at: Timestamp(comment.at),
        }
    }
}
