use api::documents as wire;
use kernel::{
    authorization::{Denied, Resource},
    ids::DocumentId,
};
use thiserror::Error;

use super::{Content, DocumentFact, Listed, VersionNumber, store};
use crate::{
    context::Context,
    history::{Authorized, Change, Entry, changed},
};

/// What a caller can do with the versions of a document, of any kind.
#[derive(Clone, Debug)]
pub struct Documents(Context);

#[derive(Debug, Error)]
pub enum DocumentError {
    #[error("this document does not have this version")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Debug, Error)]
pub enum SaveError<E> {
    #[error("this document does not exist")]
    NotFound,
    #[error(transparent)]
    Refused(E),
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("version {} was saved after you read it", newest.get())]
    Outdated { newest: VersionNumber },
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Documents {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

/// Saves the first version, in the change that makes what the document is for.
pub(crate) async fn create<C, E>(
    change: &mut Change<Authorized>,
    content: &C,
) -> Result<DocumentId, E>
where
    C: Content,
    E: From<C::Refused> + From<Denied> + From<sqlx::Error>,
{
    change.require(C::WRITE)?;
    content.follows(None, VersionNumber::FIRST, |action| {
        change.require(action).is_ok()
    })?;
    let person = change.person();
    let product = change.product().clone();
    Ok(store::insert(change.connection(), &product, content, person).await?)
}

impl Documents {
    /// Saves a new version, for a caller who read the version `read`. The same content again
    /// makes no version.
    ///
    /// # Errors
    ///
    /// Returns an error when somebody else saved one after `read`, or the caller may not make
    /// this change.
    pub async fn save<C: Content>(
        &self,
        document: DocumentId,
        read: VersionNumber,
        content: &C,
    ) -> Result<VersionNumber, SaveError<C::Refused>> {
        let mut change = self.0.begin().await?;
        let head = store::lock(change.connection(), document).await?;
        let head = head
            .filter(|head| head.kind == C::KIND)
            .ok_or(SaveError::NotFound)?;
        let mut change = change
            .authorize(C::WRITE, Resource::product(&head.product))
            .await
            .map_err(|error| error.or_hidden(SaveError::NotFound))?;
        if read != head.newest {
            return Err(SaveError::Outdated {
                newest: head.newest,
            });
        }
        let before = store::newest::<C>(change.connection(), document).await?;
        if before.content == *content.saved() {
            return Ok(read);
        }
        let number = read.next();
        content
            .follows(Some(&before.content), number, |action| {
                change.require(action).is_ok()
            })
            .map_err(SaveError::Refused)?;
        let person = change.person();
        let connection = change.connection();
        changed(store::append(connection, document, number, content, person).await?)?;
        let saved = DocumentFact::saved(read, number);
        let saved = Entry::new(&head.product, document, &saved)?;
        change.record(saved).save().await?;
        Ok(number)
    }

    /// From new to old.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not know that the document exists.
    pub async fn versions(&self, document: DocumentId) -> Result<Vec<Listed>, DocumentError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let versions = store::versions_for(&mut *db, reader, document).await?;
        if versions.is_empty() {
            return Err(DocumentError::NotFound);
        }
        Ok(versions)
    }

    /// # Errors
    ///
    /// Returns an error when there is no such version, or the caller may not know that there is.
    pub async fn version(
        &self,
        document: DocumentId,
        number: VersionNumber,
    ) -> Result<(Listed, wire::Content), DocumentError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        store::version_for(&mut *db, reader, document, number)
            .await?
            .ok_or(DocumentError::NotFound)
    }
}
