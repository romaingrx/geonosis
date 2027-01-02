use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::commits::PartDifference;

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
    /// In the order in which they land.
    pub parts: Vec<PartCode>,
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
