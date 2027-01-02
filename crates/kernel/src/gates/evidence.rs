use crate::{
    gates::Gap,
    issues::Issue,
    runs::{Job, Outcome, Run, Status},
};

/// Broken runs of one job before a person is asked.
pub const BROKEN_LIMIT: usize = 3;

/// What a gate needs, or why it is missing.
pub(crate) type Evidence<T> = Result<T, Gap>;

/// The run that did exactly this job.
pub(super) fn done<'issue>(issue: &'issue Issue, job: &Job) -> Evidence<&'issue Run> {
    newest(issue, |other| other == job, || Ok(job.clone()))
}

/// The newest wanted run, if it passed. `job` is what to start when none is there, or
/// when it has to run again.
pub(super) fn newest(
    issue: &Issue,
    wanted: impl Fn(&Job) -> bool,
    job: impl FnOnce() -> Evidence<Job>,
) -> Evidence<&Run> {
    let mut runs = issue
        .attempt_runs()
        .rev()
        .filter(|run| wanted(&run.job))
        // An answer can come while the run that asked is still at work.
        .take_while(|run| run.is_open() || !issue.retried.contains(&run.id))
        .peekable();
    let Some(run) = runs.peek().copied() else {
        return Err(Gap::Missing(job()?.into()));
    };
    match &run.status {
        Status::Asked | Status::Started => Err(Gap::Open(run.id)),
        Status::Ended(Outcome::Passed(_)) => Ok(run),
        Status::Ended(Outcome::Failed | Outcome::WrongCheck) => Err(Gap::Failed(run.id)),
        Status::Ended(Outcome::Stopped) => Err(Gap::Missing(job()?.into())),
        Status::Ended(Outcome::Broken(_)) => {
            let broken = runs
                .take_while(|other| matches!(other.status, Status::Ended(Outcome::Broken(_))))
                .count();
            if broken >= BROKEN_LIMIT {
                Err(Gap::Stuck(run.id))
            } else {
                Err(Gap::Missing(job()?.into()))
            }
        }
    }
}
