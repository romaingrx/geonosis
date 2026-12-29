//! Moves main.

use kernel::{
    commits::CommitHash,
    ids::RunId,
    runs::{Cause, Landing, Outcome, Output},
    steps::Seen,
};

use super::{
    api::{GitHubError, Moved, Repository},
    marks::{Mark, branch},
};

/// Brings a landing with a mark to its end, and tells how it ended.
///
/// Main never goes back. So once it left the base without the head, this landing can not
/// happen any more, not even through a request that is still on its way.
pub(super) async fn carry_on(
    repository: &Repository,
    run: RunId,
    landing: &Landing,
) -> Result<Option<Seen>, GitHubError> {
    let main = repository.main().await?;
    let is_sent = matches!(Mark::find(repository, run).await?, Some((Mark::Landing, _)));
    if main != landing.base || main == landing.head {
        // Also without a mark, because what is on main has landed.
        return if repository.main_has(&landing.head).await? {
            Ok(Some(landed(&landing.head)))
        } else {
            Ok(is_sent.then(refused))
        };
    }
    if !is_sent {
        return Ok(None);
    }
    open_pull_request(repository, run, &landing.head).await?;
    match repository.move_main(&landing.base, &landing.head).await? {
        Moved::Done => Ok(Some(landed(&landing.head))),
        // Another server can have been faster.
        Moved::Refused if repository.main_has(&landing.head).await? => {
            Ok(Some(landed(&landing.head)))
        }
        Moved::Refused => Ok(Some(refused())),
    }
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
    let branch = branch(run);
    let commit = repository.commit(head).await?;
    repository.set_branch(&branch, head).await?;
    repository
        .open_pull_request(&branch, commit.subject())
        .await
}
