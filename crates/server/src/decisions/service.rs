use kernel::{
    actors::CannotAnswer, ids::DecisionId, products::ProductName, reasons::Reason, steps::Question,
};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Answered, Asked, Choice, NewAnswer,
    questions::NewQuestion,
    store::{self, Open, SubjectColumn},
};
use crate::{
    context::Context,
    history::{Entry, changed},
    issues::{self, Saved},
};

/// What a caller can do with decisions.
#[derive(Clone, Debug)]
pub struct Decisions(Context);

#[derive(Debug, Error)]
pub enum DecisionError {
    #[error("this decision does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] CannotAnswer),
    #[error("this question was answered, or changed after you read it")]
    Outdated,
    #[error("`{0}` is not one of the options")]
    UnknownOption(Choice),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Decisions {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Decisions {
    /// Saves the answer of a person. They can answer for the one who was asked, who may be
    /// away.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have sent the answer, or when it does not fit the
    /// question that is open now.
    pub async fn answer(
        &self,
        decision: DecisionId,
        answer: &NewAnswer,
    ) -> Result<(), DecisionError> {
        let person = self.0.caller().answers()?;
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let open = lock(db, decision).await?;
        open.check(answer)?;
        changed(store::answer(&mut *db, decision, person, &answer.choice, &answer.reason).await?)?;
        if let (SubjectColumn::Question, Some(issue)) = (open.subject, open.issue) {
            issues::forget_failures(db, issue).await?;
        }
        let answered = Answered::entry(&open.product, open.subject, decision)?;
        change.record(answered).save().await?;
        Ok(())
    }

    /// Stops all new work and merges of a product.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have asked for it.
    pub async fn pause(&self, product: &ProductName, reason: &Reason) -> Result<(), DecisionError> {
        self.answer_pause(product, &Choice::yes(), reason).await
    }

    /// Lets the work of a product go on after a pause.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have asked for it.
    pub async fn resume(
        &self,
        product: &ProductName,
        reason: &Reason,
    ) -> Result<(), DecisionError> {
        self.answer_pause(product, &Choice::no(), reason).await
    }

    async fn answer_pause(
        &self,
        product: &ProductName,
        choice: &Choice,
        reason: &Reason,
    ) -> Result<(), DecisionError> {
        let person = self.0.caller().answers()?;
        let question = NewQuestion::pause(product);
        let mut change = self.0.begin().await?;
        let db = change.connection();
        let decision = store::insert(&mut *db, &question, person)
            .await?
            .ok_or(DecisionError::Outdated)?;
        changed(store::answer(db, decision, person, choice, reason).await?)?;
        let answered = Answered::entry(product, question.about.subject(), decision)?;
        change.record(answered).save().await?;
        Ok(())
    }
}

/// Asks each person once, so core can take the same step again.
pub(crate) async fn ask(
    db: &mut PgConnection,
    about: &Saved,
    question: &Question,
) -> sqlx::Result<Vec<Entry>> {
    let new = NewQuestion::new(about, question)?;
    let people = match question {
        Question::Approve(unapproved) => unapproved.owners.clone(),
        Question::Help(_) => [about.issue.owner].into(),
    };
    let mut entries = Vec::new();
    for person in people {
        if let Some(decision) = store::insert(&mut *db, &new, person).await? {
            entries.push(Asked::entry(&new, decision)?);
        }
    }
    Ok(entries)
}

async fn lock(db: &mut PgConnection, decision: DecisionId) -> Result<Open, DecisionError> {
    if let Some(open) = store::lock(&mut *db, decision).await? {
        Ok(open)
    } else if store::exists(db, decision).await? {
        Err(DecisionError::Outdated)
    } else {
        Err(DecisionError::NotFound)
    }
}

impl Open {
    fn check(&self, answer: &NewAnswer) -> Result<(), DecisionError> {
        if self.version != answer.version {
            Err(DecisionError::Outdated)
        } else if self.choices.contains(&answer.choice) {
            Ok(())
        } else {
            Err(DecisionError::UnknownOption(answer.choice.clone()))
        }
    }
}
