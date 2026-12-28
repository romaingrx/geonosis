use alloc::{collections::BTreeSet, string::String, vec::Vec};

use crate::{
    approvals::{Answered, Owners, Version},
    commits::CommitHash,
    criteria::Covered,
    ids::{IssueId, PersonId, RunId},
    issues::IssueState,
    repos::{Change, Commits, Repo},
    runs::{Intent, Job, Landing, Outcome, Output, Purpose, Run, Status},
};

/// Everything that is saved about one issue.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Issue {
    pub state: IssueState,
    /// Rises each time the issue goes back.
    pub attempt: u32,
    /// Builds that failed since a person last looked at them.
    pub failures: u32,
    /// Times that it went back since a person last looked at it.
    pub returns: u32,
    pub owner: PersonId,
    pub covers: BTreeSet<Covered>,
    /// The repos it may change, in the order in which they land.
    pub repos: Vec<Repo>,
    /// The issues it waits for that are still open.
    pub blocked_by: BTreeSet<IssueId>,
    /// None for work that restores a promise, which was approved with the map.
    pub goal: Option<Goal>,
    pub map: MapApproval,
    pub merge_answers: Vec<Answered>,
    pub builder: Builder,
    /// Whether the product runs somewhere after a merge.
    pub deployed: bool,
    /// The product is paused.
    pub paused: bool,
    /// A question about this issue waits for a person.
    pub undecided: bool,
    /// Runs that a person has looked at and wants to try again.
    pub retried: BTreeSet<RunId>,
    /// From old to new.
    pub runs: Vec<Run>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Goal {
    pub version: Version,
    /// What the hidden checks are written from. Names only this part of the goal, so that
    /// a new criterion for another issue does not make these checks outdated.
    pub interface: Version,
    pub owners: Owners,
    /// From old to new.
    pub answers: Vec<Answered>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct MapApproval {
    /// None when the shape should stay the same.
    pub planned: Option<Version>,
    /// The owners of every part that the plan or the build touches.
    pub owners: Owners,
    /// From old to new.
    pub answers: Vec<Answered>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Builder {
    /// Core starts a builder.
    Factory,
    /// The issue waits until somebody claims it.
    Claim,
}

/// The branches that everything lands on, as the code host shows them now.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Main {
    pub commits: Commits,
    /// Repos where another issue is landing.
    pub busy: BTreeSet<Repo>,
}

/// One thing that keeps a gate closed.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Gap {
    Blocked(BTreeSet<IssueId>),
    /// The plan names no criterion or no repo.
    NothingPlanned,
    Unapproved {
        approval: Approval,
        version: Version,
        owners: BTreeSet<PersonId>,
    },
    /// What the issue covers changed after its checks were written.
    Outdated,
    /// This job has not been done yet.
    Missing(Job),
    Open(RunId),
    Failed(RunId),
    /// Three runs of the same job in a row broke.
    Stuck(RunId),
    /// The build does not make the map change that was planned.
    MapUnchanged(RunId),
    /// The code host did not tell where main is.
    UnknownMain(Repo),
    Busy(Repo),
    /// The issue went back too often to try again without a person.
    TooManyAttempts,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Approval {
    Goal,
    MapChange,
    Merge,
}

type Evidence<T> = Result<T, Gap>;

impl Change {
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

impl Issue {
    /// Broken runs of one job before a person is asked.
    pub const BROKEN_LIMIT: usize = 3;

    /// New work and merges wait while a person has to look.
    #[must_use]
    pub const fn is_held(&self) -> bool {
        self.paused || self.undecided
    }

    /// Everything that keeps the issue in its state. The gate is open when this is empty.
    #[must_use]
    pub fn gaps(&self, main: &Main) -> Vec<Gap> {
        match self.state {
            IssueState::Plan => self.plan_gaps(),
            IssueState::Build | IssueState::Prove | IssueState::Ship if self.is_outdated() => {
                [Gap::Outdated].into()
            }
            IssueState::Build | IssueState::Prove | IssueState::Ship
                if self.can_still_be_refused() && self.goal_unapproved().is_some() =>
            {
                self.goal_unapproved().into_iter().collect()
            }
            IssueState::Build => self.build(main).err().into_iter().collect(),
            IssueState::Prove => self.prove_gaps(main),
            IssueState::Ship => self.shipped(main).err().into_iter().collect(),
            IssueState::Closed => Vec::new(),
        }
    }

    /// Whether the change, or a part of it, is on main in this attempt.
    #[must_use]
    pub fn has_landed(&self) -> bool {
        self.repos.iter().any(|repo| {
            self.is_landed(Purpose::Change, repo) && !self.is_landed(Purpose::Revert, repo)
        })
    }

    #[must_use]
    pub fn run(&self, id: RunId) -> Option<&Run> {
        self.runs.iter().find(|run| run.id == id)
    }

    /// Whether an owner said no to this version.
    pub(crate) fn is_refused(&self, approval: Approval, version: &Version) -> bool {
        match approval {
            Approval::Goal => self
                .goal
                .as_ref()
                .is_some_and(|goal| goal.owners.refused(version, &goal.answers)),
            Approval::MapChange => self.map.owners.refused(version, &self.map.answers),
            Approval::Merge => self.merge_owners().refused(version, &self.merge_answers),
        }
    }

    /// The commits of the newest build that passed, before they are combined with main.
    #[must_use]
    pub fn built(&self) -> Option<Change> {
        let is_build = |run: &&Run| matches!(run.job, Job::Build { .. });
        self.attempt_runs().rev().find(is_build).and_then(change_of)
    }

    /// The hidden checks in force. They outlive an attempt that only failed to build.
    #[must_use]
    pub fn hidden_checks(&self) -> Option<&CommitHash> {
        self.last_checks().and_then(checks_of)
    }

    /// Everyone whose parts the change touches, and the owner of the issue.
    fn merge_owners(&self) -> Owners {
        self.map.owners.and(self.owner)
    }

    fn plan_gaps(&self) -> Vec<Gap> {
        let mut gaps = Vec::new();
        if !self.blocked_by.is_empty() {
            gaps.push(Gap::Blocked(self.blocked_by.clone()));
        }
        gaps.extend(self.goal_unapproved());
        if let Err(gap) = self.done(&Job::Plan) {
            gaps.push(gap);
            return gaps;
        }
        if self.covers.is_empty() || self.repos.is_empty() {
            gaps.push(Gap::NothingPlanned);
            return gaps;
        }
        if let Some(planned) = &self.map.planned {
            gaps.extend(self.map_unapproved(planned));
        }
        let wrote = self.done(&self.write_checks());
        gaps.extend(
            wrote
                .and_then(|run| checks_of(run).ok_or(Gap::Failed(run.id)))
                .and_then(|checks| {
                    self.done(&Job::TryChecks {
                        checks: checks.clone(),
                    })
                })
                .err(),
        );
        gaps.extend(self.done(&Job::TryAccess).err());
        gaps
    }

    fn build(&self, main: &Main) -> Evidence<Change> {
        let is_build = |job: &Job| matches!(job, Job::Build { .. });
        let run = self.newest(is_build, || {
            Ok(Job::Build {
                base: self.base(main)?,
            })
        })?;
        change_of(run).ok_or(Gap::Failed(run.id))
    }

    fn prove_gaps(&self, main: &Main) -> Vec<Gap> {
        match self.build(main) {
            Err(gap) => [gap].into(),
            Ok(change) => [
                self.checked(&change).err(),
                self.done(&Job::Review { change }).err(),
            ]
            .into_iter()
            .flatten()
            .collect(),
        }
    }

    fn shipped(&self, main: &Main) -> Evidence<()> {
        let built = self.build(main)?;
        if self.can_still_be_refused()
            && let Some(gap) = unapproved(
                Approval::Merge,
                &built.version(),
                &self.merge_owners(),
                &self.merge_answers,
            )
        {
            return Err(gap);
        }
        // Once the change comes out again, nothing puts it back in this attempt.
        if let Some(reason) = self.reverted_because() {
            self.landed(Intent::Revert { because: reason }, main)?;
            return Err(Gap::Failed(reason));
        }
        if let Err(gap) = self.landed(Intent::Change, main) {
            let Gap::Failed(reason) = gap else {
                return Err(gap);
            };
            if self.has_landed() {
                self.landed(Intent::Revert { because: reason }, main)?;
            }
            return Err(gap);
        }
        if self.deployed
            && let Err(gap) = self.done(&Job::LiveCheck)
        {
            if let Gap::Failed(reason) = gap {
                self.landed(Intent::Revert { because: reason }, main)?;
            }
            return Err(gap);
        }
        self.landed(Intent::Publish, main)
    }

    /// Why the change comes out. It stays the same when main moves in between.
    fn reverted_because(&self) -> Option<RunId> {
        self.attempt_runs().find_map(|run| match &run.job {
            Job::Combine {
                intent: Intent::Revert { because },
                ..
            } => Some(*because),
            Job::Combine {
                intent: Intent::Change | Intent::Publish,
                ..
            }
            | Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::Land(_)
            | Job::LiveCheck => None,
        })
    }

    /// Lands one repo after the other. Each time main moves, the commits are made and
    /// checked again on top of it.
    fn landed(&self, intent: Intent, main: &Main) -> Evidence<()> {
        let purpose = intent.purpose();
        let Some(repo) = self.next_repo(purpose) else {
            return Ok(());
        };
        if main.busy.contains(repo) {
            return Err(Gap::Busy(repo.clone()));
        }
        let base = self.base(main)?;
        // A request that was sent counts with the main that it was made for.
        if let Some(open) = self.attempt_runs().find(|run| {
            run.is_open() && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose)
        }) {
            return Err(Gap::Open(open.id));
        }
        let change = self.combined(intent, base, main)?;
        let proof = match intent {
            Intent::Revert { because } => because,
            Intent::Change | Intent::Publish => self.checked(&change)?,
        };
        let (Some(from), Some(to)) = (change.base.get(repo), change.head.get(repo)) else {
            return Err(Gap::UnknownMain(repo.clone()));
        };
        let run = self.done(&Job::Land(Landing {
            purpose,
            repo: repo.clone(),
            base: from.clone(),
            head: to.clone(),
            proof,
        }))?;
        Err(Gap::Failed(run.id))
    }

    fn combined(&self, intent: Intent, base: Commits, main: &Main) -> Evidence<Change> {
        if intent == Intent::Change {
            let built = self.build(main)?;
            if built.base == base {
                return Ok(built);
            }
        }
        let run = self.done(&Job::Combine { intent, base })?;
        change_of(run).ok_or(Gap::Failed(run.id))
    }

    /// The run that proves these commits, with a map that was approved.
    ///
    /// The map of the whole change is approved before its first part lands. After that,
    /// main holds a part of the difference, so it is not compared again.
    fn checked(&self, change: &Change) -> Evidence<RunId> {
        let checks = self.hidden_checks().ok_or(Gap::Outdated)?;
        let run = self.done(&Job::Check {
            change: change.clone(),
            checks: checks.clone(),
        })?;
        let Status::Ended(Outcome::Passed(Output::Map(found))) = &run.status else {
            return Err(Gap::Failed(run.id));
        };
        match found {
            _ if self.has_landed() => Ok(run.id),
            Some(version) => self.map_unapproved(version).map_or(Ok(run.id), Err),
            None if self.map.planned.is_some() => Err(Gap::MapUnchanged(run.id)),
            None => Ok(run.id),
        }
    }

    fn goal_unapproved(&self) -> Option<Gap> {
        let goal = self.goal.as_ref()?;
        unapproved(Approval::Goal, &goal.version, &goal.owners, &goal.answers)
    }

    fn map_unapproved(&self, version: &Version) -> Option<Gap> {
        unapproved(
            Approval::MapChange,
            version,
            &self.map.owners,
            &self.map.answers,
        )
    }

    fn last_checks(&self) -> Option<&Run> {
        self.runs.iter().rev().find(|run| checks_of(run).is_some())
    }

    /// After a part has landed, the change is finished or taken out as it was planned.
    fn is_outdated(&self) -> bool {
        let is_good = |run: &Run| run.job == self.write_checks() && self.is_tried(run);
        !self.has_landed() && !self.last_checks().is_some_and(is_good)
    }

    fn write_checks(&self) -> Job {
        Job::WriteChecks {
            covers: self.covers.clone(),
            interface: self.goal.as_ref().map(|goal| goal.interface.clone()),
        }
    }

    /// Checks that finish late, after the issue left Plan, were never tried.
    fn is_tried(&self, wrote: &Run) -> bool {
        self.runs.iter().any(|run| {
            matches!(run.status, Status::Ended(Outcome::Passed(_)))
                && matches!(&run.job, Job::TryChecks { checks } if checks_of(wrote) == Some(checks))
        })
    }

    /// Until a part is on main, a no stops the change. After a revert there is nothing left
    /// to approve.
    fn can_still_be_refused(&self) -> bool {
        !self.has_landed() && self.reverted_because().is_none()
    }

    fn base(&self, main: &Main) -> Evidence<Commits> {
        self.repos
            .iter()
            .map(|repo| match main.commits.get(repo) {
                Some(commit) => Ok((repo.clone(), commit.clone())),
                None => Err(Gap::UnknownMain(repo.clone())),
            })
            .collect()
    }

    /// A revert goes through the repos backwards, and only through those that landed.
    fn next_repo(&self, purpose: Purpose) -> Option<&Repo> {
        let is_open = |repo: &&Repo| !self.is_landed(purpose, repo);
        match purpose {
            Purpose::Change | Purpose::Publish => self.repos.iter().find(is_open),
            Purpose::Revert => self
                .repos
                .iter()
                .rev()
                .filter(|repo| self.is_landed(Purpose::Change, repo))
                .find(is_open),
        }
    }

    fn is_landed(&self, purpose: Purpose, repo: &Repo) -> bool {
        self.attempt_runs().any(|run| {
            matches!(run.status, Status::Ended(Outcome::Passed(_)))
                && matches!(&run.job, Job::Land(landing) if landing.purpose == purpose && landing.repo == *repo)
        })
    }

    pub(crate) fn attempt_runs(&self) -> impl DoubleEndedIterator<Item = &Run> {
        self.runs
            .iter()
            .filter(|run| run.attempt == Some(self.attempt))
    }

    /// The run that did exactly this job.
    pub(crate) fn done(&self, job: &Job) -> Evidence<&Run> {
        self.newest(|other| other == job, || Ok(job.clone()))
    }

    fn newest(
        &self,
        wanted: impl Fn(&Job) -> bool,
        job: impl FnOnce() -> Evidence<Job>,
    ) -> Evidence<&Run> {
        let mut runs = self
            .attempt_runs()
            .rev()
            .filter(|run| wanted(&run.job))
            .take_while(|run| !self.retried.contains(&run.id))
            .peekable();
        let Some(run) = runs.peek().copied() else {
            return Err(Gap::Missing(job()?));
        };
        match &run.status {
            Status::Asked | Status::Started => Err(Gap::Open(run.id)),
            Status::Ended(Outcome::Passed(_)) => Ok(run),
            Status::Ended(Outcome::Failed | Outcome::WrongCheck) => Err(Gap::Failed(run.id)),
            Status::Ended(Outcome::Stopped) => Err(Gap::Missing(job()?)),
            Status::Ended(Outcome::Broken(_)) => {
                let broken = runs
                    .take_while(|other| matches!(other.status, Status::Ended(Outcome::Broken(_))))
                    .count();
                if broken >= Self::BROKEN_LIMIT {
                    Err(Gap::Stuck(run.id))
                } else {
                    Err(Gap::Missing(job()?))
                }
            }
        }
    }
}

fn unapproved(
    approval: Approval,
    version: &Version,
    owners: &Owners,
    answers: &[Answered],
) -> Option<Gap> {
    let missing = owners.unapproved(version, answers);
    (!missing.is_empty()).then(|| Gap::Unapproved {
        approval,
        version: version.clone(),
        owners: missing,
    })
}

const fn checks_of(run: &Run) -> Option<&CommitHash> {
    match &run.status {
        Status::Ended(Outcome::Passed(Output::Checks(commit))) => Some(commit),
        Status::Ended(_) | Status::Asked | Status::Started => None,
    }
}

fn change_of(run: &Run) -> Option<Change> {
    match (&run.job, &run.status) {
        (
            Job::Build { base } | Job::Combine { base, .. },
            Status::Ended(Outcome::Passed(Output::Built(head))),
        ) => Some(Change {
            base: base.clone(),
            head: head.clone(),
        }),
        _ => None,
    }
}
