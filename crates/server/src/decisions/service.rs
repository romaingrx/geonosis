use api::decisions::Input;
use kernel::{
    authorization::{Action, Denied, Resource},
    ids::{DecisionId, GoalId, IssueId, PersonId, RunId},
    products::ProductName,
    reasons::Reason,
    steps::Question,
};
use sqlx::{PgConnection, PgExecutor};
use thiserror::Error;

use super::{
    Choice, DecisionFact, NewAnswer,
    answers::Answers,
    questions::{NewQuestion, RunQuestion, takes},
    store::{self, SubjectColumn},
};
use crate::{
    context::Context,
    history::{Entry, changed},
    issues::{self, Saved},
    keys::Key as _,
};

/// What a caller can do with decisions.
#[derive(Clone, Debug)]
pub struct Decisions(Context);

#[derive(Debug, Error)]
pub enum DecisionError {
    #[error("this decision does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] Denied),
    #[error("this question was answered, or changed after you read it")]
    Outdated,
    #[error("`{0}` is not one of the options")]
    UnknownOption(Choice),
    #[error("only a yes to an approval needs no reason")]
    NeedsReason,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

impl From<Context> for Decisions {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

impl Decisions {
    /// Saves the answer of a person. An admin can answer for somebody who is away.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not answer this, or when it does not fit the
    /// question that is open now.
    pub async fn answer(
        &self,
        decision: DecisionId,
        answer: &NewAnswer,
    ) -> Result<(), DecisionError> {
        let mut change = self.0.begin().await?;
        let asked = store::lock(change.connection(), decision)
            .await?
            .ok_or(DecisionError::NotFound)?;
        let action = Action::AnswerDecision {
            asked: asked.person,
        };
        let resource = Resource::new(&asked.product, asked.issue);
        let mut change = change
            .authorize(action, resource)
            .await
            .map_err(|error| error.or_hidden(DecisionError::NotFound))?;
        let person = change.person();
        asked.check(answer)?;
        let db = change.connection();
        changed(
            store::answer(
                &mut *db,
                decision,
                person,
                &answer.choice,
                answer.reason.as_ref(),
            )
            .await?,
        )?;
        if !asked.is_from_run
            && let (SubjectColumn::Question, Some(issue)) = (asked.subject, asked.issue)
        {
            issues::forget_failures(db, issue).await?;
        }
        let answered = DecisionFact::Answered {
            subject: asked.subject.into(),
        };
        let answered = Entry::new(&asked.product, decision, &answered)?;
        change.record(answered).save().await?;
        Ok(())
    }

    /// Stops all new work and merges of a product.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not do this.
    pub async fn pause(&self, product: &ProductName, reason: &Reason) -> Result<(), DecisionError> {
        self.answer_pause(Action::PauseProduct, product, &Choice::yes(), reason)
            .await
    }

    /// Lets the work of a product go on after a pause.
    ///
    /// # Errors
    ///
    /// Returns an error when the caller may not do this.
    pub async fn resume(
        &self,
        product: &ProductName,
        reason: &Reason,
    ) -> Result<(), DecisionError> {
        self.answer_pause(Action::ResumeProduct, product, &Choice::no(), reason)
            .await
    }

    async fn answer_pause(
        &self,
        action: Action,
        product: &ProductName,
        choice: &Choice,
        reason: &Reason,
    ) -> Result<(), DecisionError> {
        let question = NewQuestion::pause(product);
        let change = self.0.begin().await?;
        let mut change = change
            .authorize(action, Resource::product(product))
            .await
            .map_err(|error| error.or_hidden(DecisionError::NotAllowed(Denied::Hidden)))?;
        let person = change.person();
        let db = change.connection();
        let decision = store::insert(&mut *db, &question, person)
            .await?
            .ok_or(DecisionError::Outdated)?;
        changed(store::answer(db, decision, person, choice, Some(reason)).await?)?;
        let answered = DecisionFact::Answered {
            subject: question.about.subject().into(),
        };
        let answered = Entry::new(product, decision, &answered)?;
        change.record(answered).save().await?;
        Ok(())
    }
}

pub(crate) async fn answers(
    db: impl PgExecutor<'_>,
    issue: Option<IssueId>,
    goal: Option<GoalId>,
) -> sqlx::Result<Answers> {
    Answers::new(store::answers(db, issue, goal).await?)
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
        Question::Help(_) | Question::WhoWasWrong(_) => [about.issue.owner].into(),
    };
    let mut entries = Vec::new();
    for person in people {
        entries.extend(ask_person(&mut *db, &new, person).await?);
    }
    Ok(entries)
}

/// None when this person has the same question already.
async fn ask_person(
    db: &mut PgConnection,
    new: &NewQuestion<'_>,
    person: PersonId,
) -> sqlx::Result<Option<Entry>> {
    let Some(decision) = store::insert(db, new, person).await? else {
        return Ok(None);
    };
    let asked = DecisionFact::Asked {
        subject: new.about.subject().into(),
        person: person.uuid(),
    };
    Entry::new(new.product, decision, &asked).map(Some)
}

/// For one run.
const QUESTIONS_LIMIT: i64 = 5;

#[derive(Debug, Error)]
pub enum RunQuestionError {
    #[error("a run can ask at most {QUESTIONS_LIMIT} questions")]
    TooMany,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// None when the run asked the same before.
pub(crate) async fn ask_from_run(
    db: &mut PgConnection,
    product: &ProductName,
    issue: IssueId,
    run: RunId,
    owner: PersonId,
    question: &RunQuestion,
) -> Result<Option<Entry>, RunQuestionError> {
    let new = NewQuestion::from_run(product, issue, run, question);
    let asked = ask_person(&mut *db, &new, owner).await?;
    if asked.is_some() && store::count_from_run(db, run).await? > QUESTIONS_LIMIT {
        return Err(RunQuestionError::TooMany);
    }
    Ok(asked)
}

/// Gives the question that the owner of the issue did not answer to the next owner. An
/// approval stays with who was asked. The kernel asks the next owner for their own yes to the
/// merge, and the owner of the goal is somebody else's concern.
pub(crate) async fn reassign(
    db: &mut PgConnection,
    about: &Saved,
    to: PersonId,
) -> sqlx::Result<Vec<Entry>> {
    let from = about.issue.owner;
    let reassigned = DecisionFact::reassigned(from, to);
    store::reassign(db, about.id, from, to)
        .await?
        .into_iter()
        .map(|decision| Entry::new(&about.product, decision, &reassigned))
        .collect()
}

impl store::Asked {
    fn needs_reason(&self, choice: &Choice) -> bool {
        match self.input {
            Input::Pick { .. } => self.subject.needs_reason(choice),
            Input::Write { .. } => false,
        }
    }

    fn check(&self, answer: &NewAnswer) -> Result<(), DecisionError> {
        if !self.is_open || self.version != answer.version {
            Err(DecisionError::Outdated)
        } else if !takes(&self.input, &answer.choice) {
            Err(DecisionError::UnknownOption(answer.choice.clone()))
        } else if answer.reason.is_none() && self.needs_reason(&answer.choice) {
            Err(DecisionError::NeedsReason)
        } else {
            Ok(())
        }
    }
}
