use crate::{
    gates::{Gap, Main, approval, build::built, done, evidence::Evidence, landing::landed},
    issues::Issue,
    runs::{Intent, Job},
};

pub(super) fn shipped(issue: &Issue, main: &Main) -> Evidence<()> {
    let change = built(issue, main)?;
    if approval::can_still_be_refused(&issue.runs, issue.attempt)
        && let Some(gap) = approval::merge(issue, &change)
    {
        return Err(gap);
    }
    // Nothing puts the change on main again in this attempt, wherever main is then.
    let over = issue.reverted_because();
    if let Some(reason) = over.or_else(|| issue.failed_landing()) {
        landed(issue, Intent::Revert { because: reason }, main)?;
        return Err(Gap::Failed(reason));
    }
    if let Err(gap) = landed(issue, Intent::Change, main) {
        let Gap::Failed(reason) = gap else {
            return Err(gap);
        };
        if issue.has_landed() {
            landed(issue, Intent::Revert { because: reason }, main)?;
        }
        return Err(gap);
    }
    if issue.deployed
        && let Err(gap) = done(issue, &Job::LiveCheck)
    {
        if let Gap::Failed(reason) = gap {
            landed(issue, Intent::Revert { because: reason }, main)?;
        }
        return Err(gap);
    }
    Ok(())
}
