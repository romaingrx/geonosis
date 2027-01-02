use kernel::{
    authorization::{Action, Denied, Resource, authorize},
    ids::{MessageId, RunId},
    messages::Words,
    runs::{Moment, NotSteered},
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Message, MessageFact, Unread,
    store::{self, About},
};
use crate::{
    authorization::person,
    context::Context,
    history::Entry,
    keys::Key as _,
    runs::{self, Locked},
};

/// What a caller can do with messages to agents.
#[derive(Clone, Debug)]
pub struct Messages(Context);

#[derive(Debug, Error)]
pub enum MessageError {
    #[error("this run does not exist")]
    NoRun,
    #[error("this run has no such message")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    NotSteered(#[from] NotSteered),
    #[error("another message has this id")]
    OtherMessage,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// What was written to a run or read by it, from old to new.
pub(super) struct Written {
    pub(super) messages: Vec<Message>,
    pub(super) can_write: bool,
}

impl From<Context> for Messages {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Messages {
    /// Saves what a person writes to the agent of this run. The same message can come twice.
    pub(super) async fn write(
        &self,
        run: RunId,
        message: MessageId,
        words: &Words,
        now: Moment,
    ) -> Result<Message, MessageError> {
        let mut change = self.0.begin().await?;
        let (locked, about) = lock(change.connection(), run).await?;
        let mut change = change
            .authorize(about.writing(), about.resource())
            .await
            .map_err(|error| error.or_hidden(MessageError::NoRun))?;
        let person = change.person();
        let db = change.connection();
        if let Some(saved) = store::find(&mut *db, message).await? {
            return if saved.is(run, person, words) {
                Ok(saved)
            } else {
                Err(MessageError::OtherMessage)
            };
        }
        locked.run.check_steered(now)?;
        let saved = store::insert(db, run, message, person, words).await?;
        let written = MessageFact::Written { run: run.uuid() };
        let written = Entry::new(&about.product, message, &written)?;
        change.record(written).save().await?;
        Ok(saved)
    }

    pub(super) async fn of_run(&self, run: RunId, now: Moment) -> Result<Written, MessageError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let (found, about) = runs::find(&mut *db, run)
            .await?
            .zip(store::about(&mut *db, run).await?)
            .ok_or(MessageError::NoRun)?;
        let principal = person(&mut *db, reader.person(), &about.product).await?;
        let may_write = match authorize(principal, about.writing(), &about.resource()) {
            Err(Denied::Hidden) => return Err(MessageError::NoRun),
            answer => answer.is_ok(),
        };
        Ok(Written {
            messages: store::of_run(&mut *db, run).await?,
            can_write: may_write && found.check_steered(now).is_ok(),
        })
    }

    /// What the agent of this run has to read, also what an earlier run of its job did not.
    pub(super) async fn unread(&self, run: RunId) -> Result<Vec<Unread>, MessageError> {
        Ok(store::unread(self.0.pool(), run).await?)
    }

    /// The agent of this run has read it. Saying it again changes nothing.
    pub(super) async fn read(&self, run: RunId, message: MessageId) -> Result<(), MessageError> {
        let mut change = self.0.begin().await?;
        let (_, about) = lock(change.connection(), run).await?;
        let mut change = change
            .authorize(Action::HandInRun, about.resource())
            .await
            .map_err(|error| error.or_hidden(MessageError::NoRun))?;
        if store::mark_read(change.connection(), run, message).await? {
            let read = Entry::new(&about.product, message, &MessageFact::Read)?;
            change.record(read).save().await?;
            Ok(())
        } else if store::find(change.connection(), message)
            .await?
            .is_some_and(|found| found.is_read_by(run))
        {
            Ok(())
        } else {
            Err(MessageError::NotFound)
        }
    }
}

/// Locks the run and its issue.
async fn lock(db: &mut PgConnection, run: RunId) -> Result<(Locked, About), MessageError> {
    let product = runs::product(&mut *db, run).await?;
    let product = product.ok_or(MessageError::NoRun)?;
    let locked = runs::lock(db, &product, run).await?;
    let about = store::about(db, run).await?;
    locked.zip(about).ok_or(MessageError::NoRun)
}

impl About {
    const fn writing(&self) -> Action {
        Action::WriteMessage {
            issue_owner: self.owner,
        }
    }

    fn resource(&self) -> Resource {
        Resource::issue(&self.product, self.issue)
    }
}
