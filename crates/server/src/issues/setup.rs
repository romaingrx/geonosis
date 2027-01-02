//! The setup that the agents of an issue come from. It stays the same while files change.

use api::issues::IssueSetup;
use kernel::{
    authorization::{Action, Denied, Resource},
    ids::PersonId,
    issues::IssueState,
    runs::Place,
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{Issue, IssueFact, Issues, saved::Saved, store};
use crate::{
    authorization::person_may,
    context::Reader,
    documents::{Version, VersionNumber},
    history::{Entry, changed},
    numbers::IssueNumber,
    setups::{self, Setup},
};

#[derive(Debug, Error)]
pub(crate) enum MoveSetupError {
    #[error("issue {0} does not exist")]
    NotFound(IssueNumber),
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("no agent worked on this issue yet, so it gets the newest setup anyway")]
    NotStarted,
    #[error("this issue is closed")]
    Closed,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl Saved {
    /// The first run of an agent chooses it, in the same change.
    pub(crate) async fn setup(&self, db: &mut PgConnection) -> sqlx::Result<Version<Setup>> {
        if let Some(number) = self.setup {
            let content = setups::at(db, &self.product, number).await?;
            return Ok(Version { number, content });
        }
        // An issue from before there were versions goes on with the first one, which has the
        // agents of that time.
        let mut runs = self.issue.runs.iter();
        let is_older = runs.any(|run| run.place == Place::Pod && run.job.facts().role.is_some());
        let setup = if is_older {
            let number = VersionNumber::FIRST;
            let content = setups::at(&mut *db, &self.product, number).await?;
            Version { number, content }
        } else {
            let newest = setups::newest(&mut *db, &self.product).await?;
            newest.ok_or(sqlx::Error::RowNotFound)?
        };
        changed(store::set_setup(db, self.id, None, setup.number).await?)?;
        Ok(setup)
    }
}

impl Issues {
    /// Its next runs get the newest agents. A run that is open keeps what it has.
    pub(super) async fn move_setup(
        &self,
        number: IssueNumber,
    ) -> Result<IssueSetup, MoveSetupError> {
        let mut change = self.0.begin().await?;
        let found = store::lock_setup(change.connection(), number)
            .await?
            .ok_or(MoveSetupError::NotFound(number))?;
        let (id, product) = (found.id.into(), found.product.into());
        let action = Action::MoveSetup {
            issue_owner: found.owner.into(),
        };
        let mut change = change
            .authorize(action, Resource::issue(&product, id))
            .await
            .map_err(|error| error.or_hidden(MoveSetupError::NotFound(number)))?;
        if IssueState::from(found.state) == IssueState::Closed {
            return Err(MoveSetupError::Closed);
        }
        let from = found.setup.ok_or(MoveSetupError::NotStarted)?;
        let db = change.connection();
        let Some(to) = setups::newer(&mut *db, &product, from).await? else {
            return Ok(wire(from, None));
        };
        changed(store::set_setup(db, id, Some(from), to).await?)?;
        let moved = Entry::new(&product, number, &IssueFact::setup_moved(from, to))?;
        change.record(moved).save().await?;
        Ok(wire(to, None))
    }
}

/// None until an agent worked on the issue.
pub(super) async fn details(
    db: &mut PgConnection,
    reader: Reader,
    issue: &Issue,
    owner: PersonId,
    setup: Option<VersionNumber>,
) -> sqlx::Result<Option<IssueSetup>> {
    let Some(number) = setup else {
        return Ok(None);
    };
    let action = Action::MoveSetup { issue_owner: owner };
    let resource = Resource::issue(&issue.product, issue.id);
    let can_move = issue.state != IssueState::Closed
        && person_may(&mut *db, reader.person(), action, &resource).await?;
    let newer = if can_move {
        setups::newer(db, &issue.product, number).await?
    } else {
        None
    };
    Ok(Some(wire(number, newer)))
}

fn wire(version: VersionNumber, newer: Option<VersionNumber>) -> IssueSetup {
    IssueSetup {
        version: version.get(),
        newer: newer.map(VersionNumber::get),
    }
}
