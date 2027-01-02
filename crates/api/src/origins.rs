//! Why a line of code is there.

use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{commits::CommitHash, times::Timestamp};

/// Names a file of a change, as the page with the code shows it.
#[derive(Clone, Debug, Deserialize, IntoParams, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct OriginsQuery {
    /// The question about the merge of this code.
    pub decision: Uuid,
    /// The number of the part in the change, from 1.
    #[param(minimum = 1)]
    pub part: u32,
    /// The name that the file has after the change.
    pub path: String,
}

/// Where the lines of a file came from that were there before the change.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LineOrigins {
    /// The commit in which the lines have these numbers.
    pub base: CommitHash,
    /// From the first line to the last. Empty for a new file.
    pub ranges: Vec<OriginRange>,
    /// Each commit that a range names, once.
    pub commits: Vec<OriginCommit>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct OriginRange {
    pub first: u32,
    pub last: u32,
    pub commit: CommitHash,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct OriginCommit {
    pub commit: CommitHash,
    /// The first line of its message.
    pub subject: String,
    #[schema(required)]
    pub author: Option<String>,
    #[schema(required)]
    pub at: Option<Timestamp>,
    pub origin: Origin,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Origin {
    /// An earlier part of the same change.
    ThisChange,
    Landed {
        issue: OriginIssue,
        /// The last build before it landed. Nobody knows which one wrote a line.
        build: Uuid,
        /// With that one, all that handed in code.
        builds: u32,
        /// Everybody who had to say yes to the merge.
        approvals: Vec<MergeApproval>,
    },
    /// The line was there before this issue, and came back when its change was taken out.
    Reverted { issue: OriginIssue },
    /// No issue that this person can see made it.
    Commit,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct OriginIssue {
    pub number: i32,
    pub title: String,
    /// The number of its goal. None for work that restores a promise.
    #[schema(required)]
    pub goal: Option<i32>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MergeApproval {
    /// The login of the person.
    pub person: String,
    pub at: Timestamp,
}
