//! The map that people write for a product: its parts, how they are linked and what they promise.

use std::{
    collections::{BTreeMap, BTreeSet},
    fmt::{self, Display, Formatter},
    io,
    string::FromUtf8Error,
};

use kernel::characters::{is_blank, is_hidden};
use serde::{Deserialize, de::DeserializeOwned};
use thiserror::Error;
use toml::de;

pub(crate) use self::names::check_names;
pub use self::{
    check::{check, true_map},
    difference::differences,
    drawing::page,
    names::InvalidName,
    tree::Tree,
};

mod check;
mod difference;
mod drawing;
mod names;
mod packages;
mod tree;
mod wire;

/// The map, which people write.
pub const MAP: &str = "architecture.toml";
/// The drawing of the map, which is generated.
pub const PAGE: &str = "architecture.md";

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Map {
    /// Folders without product code.
    unmapped: BTreeSet<String>,
    /// Files and folders that decide how a change is checked.
    safeguards: BTreeSet<String>,
    parts: BTreeMap<Id, Part>,
    /// What runs outside the code of the product.
    #[serde(default)]
    systems: BTreeMap<Id, System>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Part {
    purpose: Line,
    /// A GitHub login.
    owner: Line,
    /// The frame around it in the drawing.
    group: Option<Line>,
    folders: BTreeSet<String>,
    /// Links to a part that a manifest shows.
    uses: BTreeSet<Id>,
    /// Links to a part or a system that no manifest shows, such as HTTP, SQL or a tool
    /// that reads the files of another part.
    #[serde(default)]
    calls: BTreeSet<Id>,
    #[serde(default)]
    promises: BTreeMap<Id, Promise>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct System {
    purpose: Line,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Promise {
    text: Line,
    /// The test that guards it. Without one, the promise is unguarded.
    check: Option<Line>,
}

/// A permanent name of lowercase letters, digits and `-`.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(try_from = "String")]
struct Id(String);

/// One line of text that a person can see.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(try_from = "String")]
struct Line(String);

#[derive(Debug, Error)]
pub enum MapError {
    #[error("there is no {MAP}")]
    Missing,
    #[error("{path}: {source}")]
    Toml { path: String, source: de::Error },
    #[error("{path}: {source}")]
    Json {
        path: String,
        source: serde_json::Error,
    },
    #[error("{path}: {source}")]
    NotText { path: String, source: FromUtf8Error },
    #[error("{path}: {source}")]
    File { path: String, source: io::Error },
    #[error("cannot start git: {0}")]
    Start(#[source] io::Error),
    #[error("git failed: {0}")]
    Git(String),
    #[error("cannot understand the answer of git")]
    GitAnswer,
    #[error("{}", .0.join("\n"))]
    Untrue(Vec<String>),
}

impl Map {
    /// # Errors
    ///
    /// Returns an error when the tree has no map, or one that cannot be read.
    pub fn read(tree: &Tree) -> Result<Self, MapError> {
        let text = tree.text(MAP)?.ok_or(MapError::Missing)?;
        parse_toml(MAP, &text)
    }

    fn part_of(&self, path: &str) -> Option<(&Id, &Part)> {
        self.parts
            .iter()
            .find(|(_, part)| part.folders.iter().any(|folder| holds(folder, path)))
    }

    fn id_of(&self, path: &str) -> Option<&Id> {
        self.part_of(path).map(|(id, _)| id)
    }
}

fn parse_toml<T: DeserializeOwned>(path: &str, text: &str) -> Result<T, MapError> {
    toml::from_str(text).map_err(|source| MapError::Toml {
        path: path.to_owned(),
        source,
    })
}

/// Whether the path is this file or folder, or is inside it.
fn holds(folder: &str, path: &str) -> bool {
    path.strip_prefix(folder)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

impl TryFrom<String> for Id {
    type Error = String;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        let is_allowed = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
        if text.starts_with(|c: char| c.is_ascii_lowercase()) && text.chars().all(is_allowed) {
            Ok(Self(text))
        } else {
            Err(format!(
                "`{text}` is not an id: use lowercase letters, digits and `-`"
            ))
        }
    }
}

impl TryFrom<String> for Line {
    type Error = &'static str;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        if is_blank(&text) || text.contains(is_hidden) {
            Err("write one line of text here, without hidden characters")
        } else {
            Ok(Self(text))
        }
    }
}

impl Display for Id {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl Display for Line {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}
