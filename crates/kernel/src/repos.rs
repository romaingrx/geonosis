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
}

/// What the new commit of one repo brings. A code host carries it out and adds no rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Edit {
    /// The new commit has the author and the message of the head.
    Apply(Difference),
    /// Takes the difference out and keeps what came later, with the author of the head
    /// and the message of `git revert` for it.
    Revert(Difference),
}

/// What changed from `base` to `head`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Difference {
    pub base: CommitHash,
    pub head: CommitHash,
}

impl Combination {
    /// The edits on top of `base`. Leaves out a repo that keeps its commit.
    #[must_use]
    pub fn edits(&self, base: &Commits) -> BTreeMap<Repo, Edit> {
        match self {
            Self::Add(change) => change.edits(base, Edit::Apply),
            Self::TakeOut(change) => change.edits(base, Edit::Revert),
        }
    }
}

impl Change {
    fn edits(&self, base: &Commits, edit: fn(Difference) -> Edit) -> BTreeMap<Repo, Edit> {
        self.differences()
            .into_iter()
            .filter(|(repo, _)| base.contains_key(repo))
            .map(|(repo, difference)| (repo, edit(difference)))
            .collect()
    }

    /// Leaves out a repo that keeps its commit.
    #[must_use]
    pub fn differences(&self) -> BTreeMap<Repo, Difference> {
        self.base
            .iter()
            .filter_map(|(repo, base)| {
                let head = self.head.get(repo)?;
                let difference = Difference {
                    base: base.clone(),
                    head: head.clone(),
                };
                (base != head).then(|| (repo.clone(), difference))
            })
            .collect()
    }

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
