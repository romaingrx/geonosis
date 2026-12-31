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
    // Once the change comes out again, nothing puts it back in this attempt.
    if let Some(reason) = issue.reverted_because() {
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
    landed(issue, Intent::Publish, main)
}
