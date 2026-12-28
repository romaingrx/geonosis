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
    history::{Entry, Subject, changed},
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
        let answered = Answered {
            subject: open.subject,
        };
        let entry = Entry::new(&open.product, Subject::Decision(decision), &answered)?;
        change.record(entry).save().await?;
        Ok(())
    }

    /// Stops or continues all new work and merges of a product.
    ///
    /// # Errors
    ///
    /// Returns an error when an agent could have asked for it.
    pub async fn pause(
        &self,
        product: &ProductName,
        is_paused: bool,
        reason: &Reason,
    ) -> Result<(), DecisionError> {
        let person = self.0.caller().answers()?;
        let choice = if is_paused {
            Choice::yes()
        } else {
            Choice::no()
        };
        let question = NewQuestion::pause(product);

        let mut change = self.0.begin().await?;
        let db = change.connection();
        let decision = store::insert(&mut *db, &question, person)
            .await?
            .ok_or(DecisionError::Outdated)?;
        changed(store::answer(db, decision, person, &choice, reason).await?)?;
        let answered = Answered {
            subject: question.subject,
        };
        let entry = Entry::new(product, Subject::Decision(decision), &answered)?;
        change.record(entry).save().await?;
        Ok(())
    }
}

/// Asks each person once, so core can take the same step again.
pub(crate) async fn ask(
    db: &mut PgConnection,
    about: &Saved,
    question: &Question,
) -> sqlx::Result<Vec<Entry>> {
    let new = NewQuestion::about(about, question);
    let people = match question {
        Question::Approve(unapproved) => unapproved.owners.clone(),
        Question::Help(_) => [about.issue.owner].into(),
    };
    let asked = Asked {
        subject: new.subject,
    };
    let mut entries = Vec::new();
    for person in people {
        if let Some(id) = store::insert(&mut *db, &new, person).await? {
            entries.push(Entry::new(new.product, Subject::Decision(id), &asked)?);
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
