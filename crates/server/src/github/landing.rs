//! Moves main.

use std::time::UNIX_EPOCH;

use kernel::{
    commits::CommitHash,
    ids::RunId,
    runs::{Cause, Landing, Outcome, Output, Run},
    steps::Seen,
};

use super::{
    api::{GitHubError, Moved, Repository},
    marks::{Mark, run_branch},
};

/// Brings a landing with a mark to its end, and tells how it ended.
///
/// Main never goes back. So once it left the base without the head, this landing can not
/// happen any more, not even through a request that is still on its way.
pub(super) async fn carry_on(
    repository: &Repository,
    run: &Run,
    landing: &Landing,
) -> Result<Option<Seen>, GitHubError> {
    let main = repository.main_commit().await?;
    let is_sent = matches!(
        Mark::find(repository, run.id).await?,
        Some((Mark::Landing, _))
    );
    if main == landing.base && main != landing.head {
        if !is_sent {
            return Ok(None);
        }
        open_pull_request(repository, run.id, &landing.head).await?;
        match repository.move_main(&landing.base, &landing.head).await? {
            Moved::Done => return Ok(Some(landed(&landing.head))),
            // A rule of main can wait for a check of the pull request that still runs.
            Moved::Refused if !is_expired(run) => return Ok(Some(Seen::Running)),
            // Another server can have been faster.
            Moved::Refused => {}
        }
    }
    // Also without a mark, because what is on main has landed.
    if repository.main_contains(&landing.head).await? {
        Ok(Some(landed(&landing.head)))
    } else {
        Ok(is_sent.then(refused))
    }
}

/// Core does not end a landing that this shows as running, so the time limit counts here.
fn is_expired(run: &Run) -> bool {
    UNIX_EPOCH
        .elapsed()
        .is_ok_and(|now| run.expires_at.0 <= now.as_secs())
}

const fn refused() -> Seen {
    Seen::Finished(Outcome::Broken(Cause::Refused))
}

fn landed(head: &CommitHash) -> Seen {
    Seen::Finished(Outcome::Passed(Output::Landed(head.clone())))
}

/// Shows the commits where people expect them. GitHub closes it as merged when main has them.
async fn open_pull_request(
    repository: &Repository,
    run: RunId,
    head: &CommitHash,
) -> Result<(), GitHubError> {
    // Also one of an earlier run, because its checks count for this commit.
    if repository.has_pull_request(head).await? {
        return Ok(());
    }
    let branch = run_branch(run);
    let commit = repository.commit(head).await?;
    repository.set_branch(&branch, head).await?;
    repository
        .open_pull_request(&branch, commit.subject())
        .await
}
