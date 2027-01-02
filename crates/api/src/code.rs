use std::time::Duration;

use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{commits::PartDifference, repos::RepoName, times::Timestamp};

#[derive(Clone, Copy, Debug, Deserialize, IntoParams, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct CodeQuery {
    /// The question about the merge of this code.
    pub decision: Uuid,
}

/// The code that a question about a merge covers.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChangedCode {
    pub build: LastBuild,
    /// In the order in which they land.
    pub parts: Vec<PartCode>,
}

/// The last build of a change. Nobody knows which one wrote a line.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LastBuild {
    pub run: Uuid,
    /// Its number among all builds of the issue that handed in code, from 1.
    pub number: u32,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PartCode {
    /// The commits on main once the part has landed.
    pub difference: PartDifference,
    pub files: Vec<ChangedFile>,
    /// False when the code host can have left out files.
    pub is_whole: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChangedFile {
    pub path: String,
    pub change: FileChange,
    pub added: u32,
    pub removed: u32,
    /// The hunks as git prints them, without the header of the file. None when the code host gives
    /// none or not all of them: the file is binary or too large, or only its name changed.
    #[schema(required)]
    pub patch: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum FileChange {
    Added,
    Modified,
    Removed,
    Renamed { from: String },
}

/// What an agent changed since its run started, as `geo` saw it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum CodePiece {
    /// The whole difference of this file, so an older one of it does not count any more.
    Changed {
        at: Timestamp,
        #[schema(value_type = String)]
        repo: RepoName,
        file: ChangedFile,
    },
    /// The file is again as it was at the start.
    Restored {
        at: Timestamp,
        #[schema(value_type = String)]
        repo: RepoName,
        path: String,
    },
    /// Nothing is missing before it, and nothing comes after it.
    End,
}

/// What `geo` sends while an agent builds. Sending it again changes nothing. Without pieces, it
/// says that nothing changed.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CodePart {
    /// The `next` of the part before, or 0.
    pub position: u64,
    pub pieces: Vec<CodePiece>,
}

impl CodePart {
    /// After this time without a part, the code that core has counts as old.
    pub const SILENCE: Duration = Duration::from_secs(30);
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct LiveCodePage {
    pub items: Vec<CodePiece>,
    /// The cursor of what comes after these, also when nothing did yet.
    pub next: String,
    /// False when the agent can have changed more than core heard of.
    pub is_current: bool,
}
