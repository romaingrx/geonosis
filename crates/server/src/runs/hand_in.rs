use std::time::Duration;

use api::runs::{RunResult, branch};
use kernel::{
    authorization::{Action, Denied, Resource},
    commits::CommitHash,
    ids::RunId,
    products::ProductName,
    repos::{Change as CodeChange, Part, Repo},
    runs::{Job, Moment, NotAccepted, Outcome, Output, Place, Run},
};
use sqlx::PgConnection;
use thiserror::Error;
use tokio::time::{error::Elapsed, timeout};

use super::{
    results::{self, HandedIn, InvalidResult, Said},
    service::end,
    squashing::{Squashed, squash},
    store::{self, Locked},
};
use crate::{
    context::Context,
    decisions::RunQuestionError,
    github::{CommitWords, GitHub, GitHubError},
    history::{Authorized, Change, Recorded},
    issues::{self, InvalidPlan, IssueFact, Plan},
    keys::Key as _,
    people,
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
    #[error("a commit of {} does not contain the part before it, or the start of this run", .0.as_str())]
    OtherHistory(Repo),
    #[error(transparent)]
    GitHub(#[from] GitHubError),
    #[error("core does not know the account of the owner of this issue on the code host")]
    NoAuthor,
    #[error("the commits of this build are not one commit for each part")]
    NotSquashed,
    #[error("this run handed in other parts before")]
    OtherParts,
    #[error("GitHub did not answer in time")]
    Silent(#[from] Elapsed),
    #[error(transparent)]
    Question(#[from] RunQuestionError),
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
        locked.run.check_worker(self.0.caller(), now)
    }

    /// Core does not believe a pod. It asks GitHub without a lock, so that a slow answer holds up
    /// nobody.
    ///
    /// Makes the commits of a build, so that what lands was checked and approved.
    pub(super) async fn check_code(
        &self,
        github: &GitHub,
        product: &Product,
        run: RunId,
        handed_in: &HandedIn,
        now: Moment,
    ) -> Result<Squashed, HandInError> {
        let (mut change, locked) = self.lock(&product.name, run).await?;
        if self.is_saved(&locked, handed_in, now)? {
            return Ok(Squashed::Nothing);
        }
        let db = change.connection();
        let Outcome::Passed(output) = judge(db, &locked, handed_in.result()).await? else {
            return Ok(Squashed::Nothing);
        };
        match (output, locked.issue) {
            (Output::Built(parts), Some(issue)) => {
                let issue = issues::planned(&mut *db, issue).await?;
                let account = people::account(db, issue.owner(), GitHub::SYSTEM).await?;
                let account = account.ok_or(HandInError::NoAuthor)?;
                drop(change);
                let built = locked
                    .run
                    .job
                    .change(parts)
                    .ok_or(NotAccepted::WrongResult)?;
                let titles = results::titles(handed_in.result())?;
                timeout(GITHUB_LIMIT, async {
                    require_start(github, &locked.run, &built).await?;
                    let author = github.author(&account).await?;
                    let words = titles.iter().map(|title| CommitWords {
                        message: issue.commit_message(title.as_ref()),
                        author: author.clone(),
                    });
                    squash(github, run, &built, &words.collect::<Vec<_>>()).await
                })
                .await?
            }
            (Output::Checks(commit), _) => {
                drop(change);
                let checks_repo = product.checks_repo().ok_or(NotAccepted::WrongResult)?;
                let checked = check_pushed(github, &locked.run, checks_repo, &commit);
                timeout(GITHUB_LIMIT, checked).await??;
                Ok(Squashed::Nothing)
            }
            (Output::Built(_) | Output::Nothing | Output::Map(_) | Output::Landed(_), _) => {
                Ok(Squashed::Nothing)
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
        squashed: Option<Vec<Part>>,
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
            (Outcome::Passed(Output::Built(_)), Some(parts)) => {
                Outcome::Passed(Output::Built(parts))
            }
            (Outcome::Passed(Output::Built(_)), None) => return Err(HandInError::NotSquashed),
            (outcome, _) => outcome,
        };
        let planned = match (results::plan(handed_in.result()), locked.issue) {
            (Some(plan), Some(issue)) => {
                let fact = IssueFact::planned(store::newest_plan(&mut *db, issue).await?, run);
                Some(Plan(plan).save(db, product, issue, &fact).await?)
            }
            _ => None,
        };
        let ended = end(
            db,
            &product.name,
            run,
            &outcome,
            Some(Said::HandedIn(handed_in)),
        )
        .await?;
        let recorded = change.in_run(run).record(ended);
        planned
            .into_iter()
            .fold(recorded, Recorded::and)
            .save()
            .await?;
        Ok(())
    }
}

/// A build that goes on keeps the work that it started from. [`squash`] compares only with the
/// base.
async fn require_start(github: &GitHub, run: &Run, built: &CodeChange) -> Result<(), HandInError> {
    let head = built.head();
    for (repo, start) in run.start_commits().into_iter().flatten() {
        if built.base.get(repo) != Some(start) {
            let head = head
                .get(repo)
                .ok_or_else(|| HandInError::OtherHistory(repo.clone()))?;
            require_on_top(github, repo, head, start).await?;
        }
    }
    Ok(())
}

/// Whether the hidden checks are on the branch of this run, on top of those that it started from.
async fn check_pushed(
    github: &GitHub,
    run: &Run,
    checks_repo: &Repo,
    head: &CommitHash,
) -> Result<(), HandInError> {
    require_newest(github, run.id, checks_repo, head).await?;
    let base = run.may_read(checks_repo, Some(checks_repo));
    let base = base.ok_or_else(|| HandInError::OtherHistory(checks_repo.clone()))?;
    require_on_top(github, checks_repo, head, &base).await
}

pub(super) async fn require_newest(
    github: &GitHub,
    run: RunId,
    repo: &Repo,
    head: &CommitHash,
) -> Result<(), HandInError> {
    if github.tip(repo, &branch(run.uuid())).await?.as_ref() == Some(head) {
        Ok(())
    } else {
        Err(HandInError::NotPushed(repo.clone()))
    }
}

pub(super) async fn require_on_top(
    github: &GitHub,
    repo: &Repo,
    head: &CommitHash,
    base: &CommitHash,
) -> Result<(), HandInError> {
    if github.contains(repo, head, base).await? {
        Ok(())
    } else {
        Err(HandInError::OtherHistory(repo.clone()))
    }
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
