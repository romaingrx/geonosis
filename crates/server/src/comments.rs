//! What people say about parts of an issue.

mod parts;
mod routes;
mod service;
mod store;

use api::{
    comments::{self as wire, CommentPart, PassageSource},
    times::Timestamp,
};
use kernel::{
    comments::{Part, Source},
    ids::CommentId,
};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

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

pub(crate) struct Comment {
    pub(crate) id: CommentId,
    pub(crate) about: CommentPart,
    /// What the part said then. A change of the map is JSON.
    pub(crate) words: String,
    pub(crate) text: String,
    pub(crate) by: Login,
    at: OffsetDateTime,
    /// From old to new.
    pub(crate) replies: Vec<Reply>,
    /// None while it is open.
    resolved: Option<Resolution>,
}

#[derive(Clone)]
pub(crate) struct Reply {
    pub(crate) id: Uuid,
    pub(crate) text: String,
    pub(crate) by: Login,
    at: OffsetDateTime,
}

/// Whether the next agents read it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum State {
    Open,
    Resolved,
}

struct Resolution {
    by: Login,
    at: OffsetDateTime,
}

/// The row of the comment says what it is about, and holds every word.
#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum CommentFact {
    #[serde(rename = "comment.written")]
    Written,
    #[serde(rename = "comment.replied")]
    Replied { reply: Uuid },
    #[serde(rename = "comment.resolved")]
    Resolved,
    #[serde(rename = "comment.reopened")]
    Reopened,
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
            CommentFact::Written
            | CommentFact::Replied { .. }
            | CommentFact::Resolved
            | CommentFact::Reopened => None,
        }
    }
}

impl Comment {
    pub(crate) const fn part(&self) -> Part {
        match self.about {
            CommentPart::Cover { .. } => Part::Cover,
            CommentPart::MapChange { .. } => Part::MapChange,
            CommentPart::Passage {
                source: PassageSource::Run { .. },
                ..
            } => Part::Passage(Source::Run),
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
            replies: comment.replies.into_iter().map(Into::into).collect(),
            resolved: comment.resolved.map(|resolved| wire::CommentResolution {
                by: resolved.by.as_str().to_owned(),
                at: Timestamp(resolved.at),
            }),
        }
    }
}

impl From<&Comment> for wire::NamedComment {
    fn from(comment: &Comment) -> Self {
        Self {
            id: comment.id.uuid(),
            about: comment.about.clone(),
            words: comment.words.clone(),
            text: comment.text.clone(),
            by: comment.by.as_str().to_owned(),
        }
    }
}

impl From<Reply> for wire::CommentReply {
    fn from(reply: Reply) -> Self {
        Self {
            id: reply.id,
            text: reply.text,
            by: reply.by.as_str().to_owned(),
            at: Timestamp(reply.at),
        }
    }
}
