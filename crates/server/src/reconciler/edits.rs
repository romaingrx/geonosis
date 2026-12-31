//! What a combination means for each repo, in words that every code host knows.

use std::collections::BTreeMap;

use kernel::{
    commits::CommitHash,
    repos::{Change, Combination, Commits, Repo},
};

use crate::products::Product;

/// The folder of the product for published checks. Nobody approves these files, so they stay away
/// from its code and its workflows.
const CHECKS_FOLDER: &str = "checks";

/// What one new commit does to its repo.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Edit {
    Apply(Difference),
    /// Takes the difference out, and keeps what came later.
    Revert(Difference),
    /// Copies the files that one commit of another repo added or changed. A merge does not
    /// fit, because it can bring in the hidden checks of other issues.
    CopyFiles {
        source: Repo,
        commit: CommitHash,
        folder: &'static str,
    },
}

/// What changed from `base` to `head`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Difference {
    pub base: CommitHash,
    pub head: CommitHash,
}

/// Leaves out a repo that keeps its commit of `base`.
#[must_use]
pub fn edits(product: &Product, combination: &Combination, base: &Commits) -> BTreeMap<Repo, Edit> {
    match combination {
        Combination::Add(change) => differences(change, base, Edit::Apply),
        Combination::TakeOut(change) => differences(change, base, Edit::Revert),
        Combination::Publish(commit) => product
            .repos
            .iter()
            .find(|repo| base.contains_key(*repo))
            .map(|first| {
                let copy = Edit::CopyFiles {
                    source: product.checks_repo.clone(),
                    commit: commit.clone(),
                    folder: CHECKS_FOLDER,
                };
                (first.clone(), copy)
            })
            .into_iter()
            .collect(),
    }
}

fn differences(
    change: &Change,
    base: &Commits,
    edit: fn(Difference) -> Edit,
) -> BTreeMap<Repo, Edit> {
    base.keys()
        .filter_map(|repo| {
            let difference = Difference {
                base: change.base.get(repo)?.clone(),
                head: change.head.get(repo)?.clone(),
            };
            (difference.base != difference.head).then(|| (repo.clone(), edit(difference)))
        })
        .collect()
}
