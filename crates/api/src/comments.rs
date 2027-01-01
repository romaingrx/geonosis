use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{changes::Covered, maps::MapDifference, times::Timestamp};

/// What a person says about one part of an issue.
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
}

/// Exactly what the person read. When it changes, the comment still names the earlier one.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CommentPart {
    Cover { cover: Covered },
    MapChange { difference: MapDifference },
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewComment {
    /// A part that the issue has now. Another one is refused.
    pub about: CommentPart,
    #[schema(min_length = 1, max_length = 10_000)]
    pub text: String,
}
