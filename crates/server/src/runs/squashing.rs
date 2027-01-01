//! Turns what a builder pushed into the commits that land, so that exactly these are checked and
//! approved.

use std::{
    collections::BTreeMap,
    mem,
    time::{Duration, Instant},
};

use api::runs::branch;
use futures_util::{FutureExt as _, StreamExt as _, TryStreamExt as _, future, stream};
use kernel::{
    commits::CommitHash,
    ids::RunId,
    repos::{Change, Difference, Part},
};

use super::hand_in::HandInError;
use crate::{
    github::{CommitWords, GitHub, Place},
    keys::Key as _,
};

/// After this long no new part begins. The caller asks again, so any number of parts can land.
const TURN: Duration = Duration::from_secs(3);
/// So that GitHub does not refuse a build with many parts.
const CALLS_AT_ONCE: usize = 16;

pub(super) enum Squashed {
    /// Nothing was built, or an earlier request saved it.
    Nothing,
    Parts(Vec<Part>),
    /// Some parts are made, and another request goes on.
    Unfinished,
}

/// One commit for each part, with these words, on top of the one before it in its repo.
pub(super) async fn squash(
    github: &GitHub,
    run: RunId,
    built: &Change,
    words: &[CommitWords],
) -> Result<Squashed, HandInError> {
    let started = Instant::now();
    let parts = built.differences();
    let newest: BTreeMap<_, _> = parts.iter().map(|part| (&part.repo, &part.head)).collect();
    for (repo, head) in &newest {
        if github.tip(repo, &branch(run.uuid())).await?.as_ref() != Some(head) {
            return Err(HandInError::NotPushed((*repo).clone()));
        }
    }

    let mut made = github.made(run, newest.into_keys()).await?;
    let total = parts.len();
    let mut main = built.base.clone();
    let mut squashed = Vec::new();
    let mut repeated = Vec::new();
    let mut is_first = true;
    for ((number, part), said) in (1..).zip(&parts).zip(words) {
        let Difference { repo, .. } = part;
        let parent = main
            .get(repo)
            .ok_or_else(|| HandInError::OtherHistory(repo.clone()))?
            .clone();
        let commit = if let Some((of, commit)) = made.remove(&number) {
            if of != total {
                return Err(HandInError::OtherParts);
            }
            repeated.push((commit.clone(), part, said, parent));
            commit
        } else if is_first || started.elapsed() < TURN {
            check_repeated(github, mem::take(&mut repeated)).await?;
            is_first = false;
            if !github.contains(repo, &part.head, &part.base).await? {
                return Err(HandInError::OtherHistory(repo.clone()));
            }
            let place = Place { number, total };
            github.squash(run, place, part, said, &parent).await?
        } else {
            return Ok(Squashed::Unfinished);
        };
        main.insert(repo.clone(), commit.clone());
        squashed.push(Part {
            repo: repo.clone(),
            commit,
        });
    }
    if !made.is_empty() {
        return Err(HandInError::OtherParts);
    }
    check_repeated(github, repeated).await?;
    Ok(Squashed::Parts(squashed))
}

/// A person approves what the last request named, so an earlier one must have named the same.
async fn check_repeated(
    github: &GitHub,
    repeated: Vec<(CommitHash, &Difference, &CommitWords, CommitHash)>,
) -> Result<(), HandInError> {
    let checks: Vec<_> = repeated
        .iter()
        .map(|(made, part, words, parent)| github.is_squashed(made, part, words, parent).boxed())
        .collect();
    let are_squashed = stream::iter(checks).buffer_unordered(CALLS_AT_ONCE);
    if are_squashed.try_all(future::ready).await? {
        Ok(())
    } else {
        Err(HandInError::OtherParts)
    }
}
