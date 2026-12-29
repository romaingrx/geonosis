use alloc::{borrow::ToOwned as _, collections::BTreeMap, string::String};

use thiserror::Error;

use crate::{approvals::Version, commits::CommitHash};

/// A repo on the code host, as `owner/name`. A planner in a pod can name one.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Repo(String);

#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
#[error("a repo is `owner/name`, with letters, digits, dots, hyphens and underscores")]
pub struct InvalidRepo;

impl Repo {
    /// # Errors
    ///
    /// Returns an error when the text is not an owner and a name.
    pub fn parse(text: &str) -> Result<Self, InvalidRepo> {
        let word = |part: &str| {
            !matches!(part, "" | "." | "..")
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b".-_".contains(&byte))
        };
        match text.split_once('/') {
            Some((owner, name)) if word(owner) && word(name) => Ok(Self(text.to_owned())),
            Some(_) | None => Err(InvalidRepo),
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// One commit in each repo of a product. Most products have one repo.
pub type Commits = BTreeMap<Repo, CommitHash>;

/// The commits to land, and the main branches that they were built on.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Change {
    pub base: Commits,
    pub head: Commits,
}

/// The commits that a run puts on top of the newest main.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Combination {
    Add(Change),
    /// Everything that came between the base and the head.
    TakeOut(Change),
    /// The hidden checks, from the repo of the checks.
    Publish(CommitHash),
}

impl Change {
    /// What a person approves when they approve the merge of these commits.
    #[must_use]
    pub fn version(&self) -> Version {
        let mut text = String::new();
        for (repo, commit) in &self.head {
            for part in [repo.as_str(), "@", commit.as_str(), "\n"] {
                text.push_str(part);
            }
        }
        Version::new(text)
    }
}
