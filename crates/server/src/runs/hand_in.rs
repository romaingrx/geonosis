use std::{collections::BTreeMap, time::Duration};

use api::runs::{RunResult, branch};
use kernel::{
    authorization::{Action, Denied, Resource},
    ids::RunId,
    products::ProductName,
    repos::{Commits, Difference, Repo},
    runs::{Cause, Job, Moment, NotAccepted, Outcome, Output, Place, Run},
};
use sqlx::PgConnection;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{
    results::{self, HandedIn, InvalidResult},
    service::end,
    store::{self, Locked},
};
use crate::{
    context::Context,
    github::{CommitWords, GitHub, GitHubError},
    history::{Authorized, Change, Recorded},
    issues::{self, InvalidPlan, IssueFact, Plan},
    keys::Key as _,
    people::{self, System},
    products::Product,
};

/// Shorter than the limit of a request, so that a request does not outlive its answer.
const GITHUB_LIMIT: Duration = Duration::from_secs(8);

/// What a caller can do with runs.
#[derive(Clone, Debug)]
pub struct Runs(pub(super) Context);

#[derive(Debug, Error)]
pub enum HandInError {
    #[error("this run does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    NotAccepted(#[from] NotAccepted),
    #[error(transparent)]
    InvalidResult(#[from] InvalidResult),
    #[error(transparent)]
    InvalidPlan(#[from] InvalidPlan),
    #[error("a pod handed in before core saw its image, so it has to try again")]
    UnknownImage,
    #[error("the commit of {} is not the newest one on the branch of this run", .0.as_str())]
    NotPushed(Repo),
    #[error("the commit of {} does not contain the one that this run started from", .0.as_str())]
    OtherHistory(Repo),
    #[error(transparent)]
    GitHub(#[from] GitHubError),
    #[error("core does not know the GitHub account of the owner of this issue")]
    NoAuthor,
    #[error("GitHub did not answer in time")]
    Silent(#[from] Elapsed),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Runs {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Runs {
    pub(super) fn asking(&self) -> Result<RunId, HandInError> {
        self.0.caller().run().ok_or(HandInError::NotFound)
    }

    pub(super) async fn product(&self, run: RunId) -> Result<ProductName, HandInError> {
        let product = store::product(self.0.pool(), run).await?;
        product.ok_or(HandInError::NotFound)
    }

    /// Locks the run, for a caller who may hand in for it.
    pub(super) async fn lock(
        &self,
        product: &ProductName,
        run: RunId,
    ) -> Result<(Change<Authorized>, Locked), HandInError> {
        let mut change = self.0.begin().await?;
        let locked = store::lock(change.connection(), product, run)
            .await?
            .ok_or(HandInError::NotFound)?;
        let change = change
            .authorize(Action::HandInRun, Resource::new(product, locked.issue))
            .await
            .map_err(|error| error.or_hidden(HandInError::NotFound))?;
        Ok((change, locked))
    }

    pub(super) async fn open(
        &self,
        product: &Product,
        run: RunId,
        now: Moment,
    ) -> Result<Run, HandInError> {
        let (_, locked) = self.lock(&product.name, run).await?;
        self.check_open(&locked, now)?;
        Ok(locked.run)
    }

    /// Whether the run is still at work for this caller.
    pub(super) fn check_open(&self, locked: &Locked, now: Moment) -> Result<(), NotAccepted> {
        // Every run can break, so this asks only if the caller may hand in something.
        let anything = Outcome::Broken(Cause::Unusable);
        locked.run.hand_in(self.0.caller(), now, &anything)
    }

    /// Core does not believe a pod. It asks GitHub without a lock, so that a slow answer holds up
    /// nobody.
    ///
    /// Returns the commits of a build as they will land: one in each repo, by the owner of the
    /// issue. Everything after the build is about these, so what lands was checked and approved.
    pub(super) async fn check_code(
        &self,
        github: &GitHub,
        product: &Product,
        run: RunId,
        handed_in: &HandedIn,
        now: Moment,
    ) -> Result<Option<Commits>, HandInError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        if self.is_saved(&locked, handed_in, now)? {
            return Ok(None);
        }
        let db = change.connection();
        let Outcome::Passed(output) = judge(db, &locked, handed_in.result()).await? else {
            return Ok(None);
        };
        let checks_repo = &product.checks_repo;
        match (output, locked.issue) {
            (Output::Built(head), Some(issue)) => {
                let issue = issues::planned(&mut *db, issue).await?;
                let account = people::account(db, issue.owner(), System::Github).await?;
                let account = account.ok_or(HandInError::NoAuthor)?;
                drop(change);
                let message = issue.commit_message();
                let squashed = async {
                    let built = check_pushed(github, &locked.run, checks_repo, head).await?;
                    let author = github.author(&account).await?;
                    squash(github, run, built, &CommitWords { message, author }).await
                };
                Ok(Some(timeout(GITHUB_LIMIT, squashed).await??))
            }
            (Output::Checks(commit), _) => {
                drop(change);
                let head = [(checks_repo.clone(), commit)].into();
                let checked = check_pushed(github, &locked.run, checks_repo, head);
                timeout(GITHUB_LIMIT, checked).await??;
                Ok(None)
            }
            (Output::Built(_) | Output::Nothing | Output::Map(_) | Output::Landed(_), _) => {
                Ok(None)
            }
        }
    }

    /// Fails when the run cannot take it any more.
    fn is_saved(
        &self,
        locked: &Locked,
        handed_in: &HandedIn,
        now: Moment,
    ) -> Result<bool, NotAccepted> {
        match self.check_open(locked, now) {
            Err(NotAccepted::Ended) if locked.holds(handed_in) => Ok(true),
            open => open.map(|()| false),
        }
    }

    /// Saves a result with everything that it changes. The same result can come twice, when
    /// the first answer got lost. `squashed` takes the place of the commits of a build.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not hand in this result now, or when the result
    /// does not fit the run. Then nothing is written.
    pub async fn hand_in(
        &self,
        product: &Product,
        run: RunId,
        handed_in: &HandedIn,
        squashed: Option<Commits>,
        now: Moment,
    ) -> Result<(), HandInError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        let db = change.connection();
        if self.is_saved(&locked, handed_in, now)? {
            return Ok(());
        }
        if locked.run.place == Place::Pod && locked.image.is_none() {
            return Err(HandInError::UnknownImage);
        }

        let outcome = match (judge(db, &locked, handed_in.result()).await?, squashed) {
            (Outcome::Passed(Output::Built(_)), Some(head)) => Outcome::Passed(Output::Built(head)),
            (outcome, _) => outcome,
        };
        let planned = match (results::plan(handed_in.result()), locked.issue) {
            (Some(plan), Some(issue)) => {
                let fact = IssueFact::planned(store::newest_plan(&mut *db, issue).await?, run);
                Some(Plan(plan).save(db, product, issue, &fact).await?)
            }
            _ => None,
        };
        let ended = end(db, &product.name, run, &outcome, Some(handed_in)).await?;
        let recorded = change.in_run(run).record(ended);
        planned
            .into_iter()
            .fold(recorded, Recorded::and)
            .save()
            .await?;
        Ok(())
    }
}

async fn check_pushed(
    github: &GitHub,
    run: &Run,
    checks_repo: &Repo,
    pushed: Commits,
) -> Result<BTreeMap<Repo, Difference>, HandInError> {
    let branch = branch(run.id.uuid());
    let mut checked = BTreeMap::new();
    for (repo, head) in pushed {
        if github.tip(&repo, &branch).await?.as_ref() != Some(&head) {
            return Err(HandInError::NotPushed(repo));
        }
        let Some(base) = run.may_read(&repo, checks_repo).cloned() else {
            return Err(HandInError::OtherHistory(repo));
        };
        if !github.contains(&repo, &head, &base).await? {
            return Err(HandInError::OtherHistory(repo));
        }
        checked.insert(repo, Difference { base, head });
    }
    Ok(checked)
}

async fn squash(
    github: &GitHub,
    run: RunId,
    built: BTreeMap<Repo, Difference>,
    words: &CommitWords,
) -> Result<Commits, HandInError> {
    let mut squashed = Commits::new();
    for (repo, difference) in built {
        let commit = if difference.base == difference.head {
            difference.head
        } else {
            github.squash(run, &repo, &difference, words).await?
        };
        squashed.insert(repo, commit);
    }
    Ok(squashed)
}

/// Compares the result with what is saved, and says how the run ended.
async fn judge(
    db: &mut PgConnection,
    locked: &Locked,
    result: &RunResult,
) -> Result<Outcome, HandInError> {
    let written = match (&locked.run.job, locked.issue) {
        (Job::TryChecks { checks } | Job::Check { checks, .. }, Some(issue)) => {
            Some(store::written(db, issue, checks).await?)
        }
        _ => None,
    };
    let outcome = results::outcome(&locked.run.job, result, written.as_ref())?;
    locked.run.accept(&outcome)?;
    if let Outcome::Passed(Output::Checks(commit)) = &outcome
        && store::is_written(db, locked.run.id, commit).await?
    {
        return Err(InvalidResult::SameChecks.into());
    }
    Ok(outcome)
}

impl Locked {
    fn holds(&self, handed_in: &HandedIn) -> bool {
        self.summary.as_deref() == Some(handed_in.summary())
            && self.report.as_ref() == Some(handed_in.result())
    }
}
