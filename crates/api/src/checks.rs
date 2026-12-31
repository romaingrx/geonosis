//! What the pod with the hidden checks and the pod with the product say to each other.
//!
//! The checks never link the product, because its code could read or stop them. They
//! ask, and compare the answer on their own side. So a question never holds what the
//! checks expect.

use serde::{Deserialize, Serialize};

/// Also spelled in `infra/machine/k3s`.
pub const PRODUCT_PORT: u16 = 4003;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Question {
    pub arguments: Vec<String>,
    pub input: Vec<u8>,
    /// All files that the program finds in its folder.
    pub files: Vec<File>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(deny_unknown_fields)]
pub struct File {
    pub path: FilePath,
    pub content: Vec<u8>,
    pub is_executable: bool,
}

/// Leads to a place inside the folder of the program.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct FilePath(String);

impl FilePath {
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl TryFrom<String> for FilePath {
    type Error = &'static str;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        let leaves = text.split('/').any(|name| matches!(name, "" | "." | ".."));
        if leaves || text.contains('\0') {
            Err("this is no path to a file inside a folder")
        } else {
            Ok(Self(text))
        }
    }
}

impl From<FilePath> for String {
    fn from(path: FilePath) -> Self {
        path.0
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Answer {
    Exited {
        code: u8,
        output: Vec<u8>,
        errors: Vec<u8>,
        /// All files in the folder of the program after it ended.
        files: Vec<File>,
    },
    Crashed,
    TookTooLong,
    /// The question or what the program left cannot be passed on.
    Refused {
        reason: String,
    },
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum BuildAnswer {
    Built,
    NotBuilt { errors: String },
}
