//! Moves main.

use std::collections::BTreeSet;

use kernel::{
    characters::{is_blank, is_hidden},
    commits::CommitHash,
    ids::RunId,
    runs::{Cause, Landing, Moment, Outcome, Output, Run},
    steps::Seen,
};

use super::{
    api::{GitHubError, Moved, PullRequestState, Repository},
    marks::{Mark, landing_branch},
};
use crate::reconciler::Progress;

/// Goes on with a landing that has a mark, and tells how it stands. It fails at
/// once when a check that main requires failed. While another rule of main refuses it, for
/// example because a check still runs, it waits until its time limit.
///
/// Main never goes back. So once it left the base without the head, this landing can not
/// happen any more, not even through a request that is still on its way.
pub(super) async fn carry_on(
    repository: &Repository,
    run: &Run,
    landing: &Landing,
    now: Moment,
) -> Result<Option<Progress>, GitHubError> {
    let main = repository.main_commit().await?;
    let marks = Mark::all(repository, run.id).await?;
    let is_sent = marks.iter().any(|(mark, _)| *mark == Mark::Landing);
    if main == landing.base && main != landing.head {
        if !is_sent {
            return Ok(None);
        }
        let can_wait = !run.is_expired(now);
        match repository.pull_request(&landing_branch(run.id)).await? {
            // GitHub limits how often it is asked to change something.
            Some(pull) if pull.state == PullRequestState::Blocked && can_wait => {
                let failed = repository
                    .failed_checks(&pull, &landing.head, asked_at(run))
                    .await?;
                return Ok(Some(if failed.is_empty() {
                    Seen::Running.into()
                } else {
                    checks_failed(&failed)
                }));
            }
            Some(_) => {}
            None => open_pull_request(repository, run.id, &landing.head).await?,
        }
        match repository.move_main(&landing.base, &landing.head).await? {
            Moved::Done => return Ok(Some(landed(&landing.head))),
            Moved::Refused if can_wait => return Ok(Some(Seen::Running.into())),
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

fn refused() -> Progress {
    Seen::Finished(Outcome::Broken(Cause::Refused)).into()
}

fn landed(head: &CommitHash) -> Progress {
    Seen::Finished(Outcome::Passed(Output::Landed(head.clone()))).into()
}

/// One name on each line, without what a person would not see.
fn checks_failed(names: &BTreeSet<String>) -> Progress {
    let visible = |name: &String| name.replace(is_hidden, "");
    let names: Vec<_> = names.iter().map(visible).collect();
    Progress {
        seen: Seen::Finished(Outcome::Failed),
        summary: Some(names.join("\n")).filter(|names| !is_blank(names)),
    }
}

/// What a check of this commit said before is known already, and a person can let it land again.
fn asked_at(run: &Run) -> Moment {
    let limit = run.job.facts().time_limit.as_secs();
    Moment(run.expires_at.0.saturating_sub(limit))
}

/// Shows the commits where people expect them. GitHub closes it as merged when main has them.
async fn open_pull_request(
    repository: &Repository,
    run: RunId,
    head: &CommitHash,
) -> Result<(), GitHubError> {
    let branch = landing_branch(run);
    let commit = repository.commit(head).await?;
    repository.set_branch(&branch, head).await?;
    repository
        .open_pull_request(&branch, commit.subject())
        .await
}
