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

/// The folder of the product for published checks. Nobody approves these files, so they stay away
/// from its code and its workflows.
const CHECKS_FOLDER: &str = "checks";

/// The commits that a run puts on top of the newest main.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Combination {
    Add(Change),
    /// Everything that came between the base and the head.
    TakeOut(Change),
    /// The hidden checks, from the repo of the checks.
    Publish(CommitHash),
}

/// What the new commit of one repo brings. A code host carries it out and adds no rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Edit {
    /// The new commit has the message of the head.
    Apply(Difference),
    /// Takes the difference out and keeps what came later, with the message of `git revert`
    /// for the head.
    Revert(Difference),
    /// Copies the files that one commit of another repo added or changed, with its message.
    /// Without such a file, there is no new commit. A merge commit has to be refused as an
    /// edit that does not fit, because it can bring in the hidden checks of other issues.
    CopyFiles {
        source: Repo,
        commit: CommitHash,
        /// Where they go in the repo of the new commit. Below it, their paths stay the same.
        folder: &'static str,
    },
}

/// What changed from `base` to `head`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Difference {
    pub base: CommitHash,
    pub head: CommitHash,
}

impl Combination {
    /// The edits on top of `base`. Leaves out a repo that keeps its commit. `repos` are those
    /// of the product, and the first one that the issue touches gets the checks.
    #[must_use]
    pub fn edits(
        &self,
        repos: &[Repo],
        checks_repo: &Repo,
        base: &Commits,
    ) -> BTreeMap<Repo, Edit> {
        match self {
            Self::Add(change) => change.edits(base, Edit::Apply),
            Self::TakeOut(change) => change.edits(base, Edit::Revert),
            Self::Publish(commit) => {
                let first = repos.iter().find(|repo| base.contains_key(*repo));
                let copy = |repo: &Repo| {
                    let edit = Edit::CopyFiles {
                        source: checks_repo.clone(),
                        commit: commit.clone(),
                        folder: CHECKS_FOLDER,
                    };
                    (repo.clone(), edit)
                };
                first.map(copy).into_iter().collect()
            }
        }
    }
}

impl Change {
    fn edits(&self, base: &Commits, edit: fn(Difference) -> Edit) -> BTreeMap<Repo, Edit> {
        base.keys()
            .filter_map(|repo| {
                let difference = Difference {
                    base: self.base.get(repo)?.clone(),
                    head: self.head.get(repo)?.clone(),
                };
                (difference.base != difference.head).then(|| (repo.clone(), edit(difference)))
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
