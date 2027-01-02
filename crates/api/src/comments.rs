use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{changes::Covered, maps::MapDifference, times::Timestamp};

/// What a person says about one part of an issue or a document, with everything that people
/// answered.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Comment {
    pub id: Uuid,
    pub about: CommentPart,
    /// What the part said then. A change of the map is JSON, as agents read it.
    pub words: String,
    pub text: String,
    /// The login of the person who wrote it.
    pub by: String,
    pub at: Timestamp,
    /// From old to new.
    pub replies: Vec<CommentReply>,
    /// None while agents read it.
    pub resolved: Option<CommentResolution>,
}

/// A comment as the history names it, without what people answered.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NamedComment {
    pub id: Uuid,
    pub about: CommentPart,
    /// What the part said then. A change of the map is JSON, as agents read it.
    pub words: String,
    pub text: String,
    /// The login of the person who wrote it.
    pub by: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CommentReply {
    pub id: Uuid,
    pub text: String,
    /// The login of the person who wrote it.
    pub by: String,
    pub at: Timestamp,
}

/// Who resolved a comment.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CommentResolution {
    pub by: String,
    pub at: Timestamp,
}

/// Exactly what the person read. When it changes, the comment still names the earlier one.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CommentPart {
    Cover {
        cover: Covered,
    },
    MapChange {
        difference: MapDifference,
    },
    /// Some words of a text.
    Passage {
        source: PassageSource,
        quote: TextQuote,
    },
}

/// The text that a person quotes.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum PassageSource {
    /// What a run said.
    Run { run: Uuid },
    /// What a run asked a person.
    Question { decision: Uuid },
    /// A text that people edit, as it was in this version.
    Document {
        document: Uuid,
        #[schema(minimum = 1)]
        version: i32,
        field: DocumentField,
    },
}

/// Which text of a document it is.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum DocumentField {
    /// All of a document that is one text.
    Text,
    /// The reason of a goal.
    Why,
    /// The interface of a goal.
    Interface,
}

/// The `TextQuoteSelector` of the W3C Web Annotation model. The text around the words finds
/// them again when they come more than once.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct TextQuote {
    #[schema(min_length = 1, max_length = 10_000)]
    pub exact: String,
    #[schema(max_length = 100)]
    pub prefix: String,
    #[schema(max_length = 100)]
    pub suffix: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewComment {
    /// A part that the issue has now. Another one is refused, and so are words of a document.
    pub about: CommentPart,
    #[schema(min_length = 1, max_length = 10_000)]
    pub text: String,
}

/// From old to new.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Comments {
    pub items: Vec<Comment>,
}

/// A comment on some words of a document.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewDocumentComment {
    /// The one that the caller read, which can be an older one.
    #[schema(minimum = 1)]
    pub version: i32,
    pub field: DocumentField,
    pub quote: TextQuote,
    #[schema(min_length = 1, max_length = 10_000)]
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewReply {
    #[schema(min_length = 1, max_length = 10_000)]
    pub text: String,
    /// Whether the comment is then resolved. Without it, the reply opens a resolved one again.
    pub resolve: bool,
}
