//! Moves main.

use kernel::{
    commits::CommitHash,
    ids::RunId,
    runs::{Cause, Landing, Moment, Outcome, Output, Run},
    steps::Seen,
};

use super::{
    api::{GitHubError, Moved, PullRequestState, Repository},
    marks::{Mark, run_branch},
};

/// Goes on with a landing that has a mark, and tells how it stands. While a rule of main
/// refuses it, for example because a check still runs, it waits until its time limit.
///
/// Main never goes back. So once it left the base without the head, this landing can not
/// happen any more, not even through a request that is still on its way.
pub(super) async fn carry_on(
    repository: &Repository,
    run: &Run,
    landing: &Landing,
    now: Moment,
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
        let can_wait = !run.is_expired(now);
        match repository.pull_request_state(&run_branch(run.id)).await? {
            // GitHub limits how often it is asked to change something.
            Some(PullRequestState::Blocked) if can_wait => return Ok(Some(Seen::Running)),
            Some(_) => {}
            None => open_pull_request(repository, run.id, &landing.head).await?,
        }
        match repository.move_main(&landing.base, &landing.head).await? {
            Moved::Done => return Ok(Some(landed(&landing.head))),
            Moved::Refused if can_wait => return Ok(Some(Seen::Running)),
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
    let branch = run_branch(run);
    let commit = repository.commit(head).await?;
    repository.set_branch(&branch, head).await?;
    repository
        .open_pull_request(&branch, commit.subject())
        .await
}
