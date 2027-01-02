use auth::{
    Token,
    github::{Answer, GitHubSignIn, Question, SignInError},
};
use kernel::{authorization::Denied, ids::PersonId};
use sqlx::PgPool;
use thiserror::Error;

use super::store;
use crate::{
    context::Context,
    people::{self, Account},
};

#[derive(Debug, Error)]
pub(super) enum EnterError {
    #[error("nobody here has this account")]
    NoAccess,
    #[error(transparent)]
    GitHub(#[from] SignInError),
    #[error(transparent)]
    Database(#[from] sqlx::Error),
}

/// The person who is signed in, about themselves.
pub(super) struct SignedIn(Context);

impl From<Context> for SignedIn {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

#[derive(Debug, Error)]
pub(super) enum LoginError {
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error(transparent)]
    Database(#[from] sqlx::Error),
}

impl SignedIn {
    pub(super) async fn login(&self) -> Result<String, LoginError> {
        let person = self.0.reader()?.person();
        Ok(people::login(self.0.pool(), person).await?)
    }
}

/// Which browser belongs to whom. A session changes nothing about a product, so it is not in
/// the history.
#[derive(Clone, Debug)]
pub(crate) struct Sessions(PgPool);

impl Sessions {
    pub(crate) const fn new(pool: PgPool) -> Self {
        Self(pool)
    }

    /// None when this session ended or never was.
    pub(crate) async fn person(&self, token: &Token) -> sqlx::Result<Option<PersonId>> {
        store::person(&self.0, &token.hash()).await
    }

    /// Lets in only whom Geonosis knows, and changes nothing about them.
    pub(super) async fn enter(
        &self,
        github: &GitHubSignIn,
        asked: Option<Question>,
        answer: Answer,
    ) -> Result<Token, EnterError> {
        let consent = asked.ok_or(SignInError::NotAsked)?.answered_by(answer)?;
        let user = github.user(consent).await?;
        let person = people::of_account(&self.0, &Account::on_github(user.get())).await?;
        let person = person.ok_or(EnterError::NoAccess)?;
        store::delete_old(&self.0).await?;
        let token = Token::random();
        store::insert(&self.0, &token.hash(), person).await?;
        Ok(token)
    }

    pub(super) async fn leave(&self, token: &Token) -> sqlx::Result<()> {
        store::delete(&self.0, &token.hash()).await
    }
}
