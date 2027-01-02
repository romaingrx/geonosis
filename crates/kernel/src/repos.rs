use alloc::{borrow::ToOwned as _, collections::BTreeMap, string::String, vec::Vec};
use core::mem;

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

/// One commit that lands alone, on top of the part before it in its repo.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Part {
    pub repo: Repo,
    pub commit: CommitHash,
}

/// The parts to land, in this order, and the main branches that they were built on.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Change {
    pub base: Commits,
    pub parts: Vec<Part>,
}

/// What changed in a repo from `base` to `head`.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Difference {
    pub repo: Repo,
    pub base: CommitHash,
    pub head: CommitHash,
}

/// What a new commit brings. A code host carries it out and adds no rule.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Edit {
    /// The new commit has the author and the message of the head.
    Apply(Difference),
    /// Takes the difference out and keeps what came later, with the author of the head
    /// and the message of `git revert` for it.
    Revert(Difference),
}

impl Edit {
    #[must_use]
    pub const fn difference(&self) -> &Difference {
        match self {
            Self::Apply(difference) | Self::Revert(difference) => difference,
        }
    }
}

impl Change {
    /// Where main is in each repo when only its first parts landed.
    #[must_use]
    pub fn after(&self, parts: usize) -> Commits {
        let mut main = self.base.clone();
        let landed = self.parts.iter().take(parts).cloned();
        main.extend(landed.map(|Part { repo, commit }| (repo, commit)));
        main
    }

    #[must_use]
    pub fn head(&self) -> Commits {
        self.after(self.parts.len())
    }

    /// What each part changes. Leaves out a part in a repo without a base.
    #[must_use]
    pub fn differences(&self) -> Vec<Difference> {
        let mut main = self.base.clone();
        let parts = self.parts.iter().cloned();
        parts
            .filter_map(|Part { repo, commit }| {
                let base = main.get_mut(&repo)?;
                Some(Difference {
                    base: mem::replace(base, commit.clone()),
                    head: commit,
                    repo,
                })
            })
            .collect()
    }

    /// Whether each part is for a repo of the base.
    #[must_use]
    pub fn fits_base(&self) -> bool {
        self.differences().len() == self.parts.len()
    }

    /// Whether there is a part, and each one brings something new.
    #[must_use]
    pub fn is_new(&self) -> bool {
        !self.parts.is_empty() && self.differences().iter().all(|part| part.base != part.head)
    }

    /// What a person approves when they approve the merge of these parts.
    #[must_use]
    pub fn version(&self) -> Version {
        let mut text = String::new();
        for Part { repo, commit } in &self.parts {
            for word in [repo.as_str(), "@", commit.as_str(), "\n"] {
                text.push_str(word);
            }
        }
        Version::new(text)
    }
}
