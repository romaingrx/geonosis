use api::decisions::NewAnswer;
use kernel::{
    actors::{Actor, Caller, CannotAnswer},
    gates::{Approval, Gap, Unapproved},
    ids::DecisionId,
    products::{InvalidProductName, ProductName},
    steps::Question,
};
use serde::Serialize;
use sqlx::{PgConnection, PgPool};
use thiserror::Error;

use super::store::{self, NewQuestion, SubjectColumn};
use crate::{
    history::{Change, Entry, Fact, changed},
    issues::{self, Saved},
    keys::Key as _,
};

const YES_OR_NO: &[&str] = &["yes", "no"];

#[derive(Debug, Error)]
pub enum DecisionError {
    #[error("this decision does not exist")]
    NotFound,
    #[error(transparent)]
    NotAllowed(#[from] CannotAnswer),
    #[error("this question was answered, or changed after you read it")]
    Outdated,
    #[error("`{0}` is not one of the options")]
    UnknownOption(String),
    #[error("an answer needs a reason")]
    NoReason,
    #[error(transparent)]
    InvalidProduct(#[from] InvalidProductName),
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Serialize)]
pub(crate) struct Asked {
    subject: SubjectColumn,
}

impl Fact for Asked {
    const NAME: &'static str = "decision.asked";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Answered {
    subject: SubjectColumn,
}

impl Fact for Answered {
    const NAME: &'static str = "decision.answered";
    const VERSION: i32 = 1;
}

/// Asks each person once, so core can take the same step again.
pub(crate) async fn ask(
    db: &mut PgConnection,
    product: &ProductName,
    about: &Saved,
    question: &Question,
) -> sqlx::Result<Vec<Entry<Asked>>> {
    let new = NewQuestion::new(product, about, question);
    let people = match question {
        Question::Approve(unapproved) => unapproved.owners.clone(),
        Question::Help(_) => [about.issue.owner].into(),
    };
    let mut entries = Vec::new();
    for person in people {
        let asked = store::insert(&mut *db, &new, person).await?;
        let fact = Asked {
            subject: new.subject,
        };
        entries.extend(asked.map(|id| entry(Actor::Core, product, id, fact)));
    }
    Ok(entries)
}

/// Saves the answer of a person. They can answer for the one who was asked, who may be away.
///
/// # Errors
///
/// Returns an error when an agent could have sent the answer, or when it does not fit the
/// question that is open now.
pub async fn answer(
    pool: &PgPool,
    caller: Caller,
    decision: DecisionId,
    new: &NewAnswer,
) -> Result<(), DecisionError> {
    let person = caller.answers()?;
    if new.reason.trim().is_empty() {
        return Err(DecisionError::NoReason);
    }

    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let Some(open) = store::lock(db, decision).await? else {
        return Err(if store::exists(db, decision).await? {
            DecisionError::Outdated
        } else {
            DecisionError::NotFound
        });
    };
    if open.version != new.version {
        return Err(DecisionError::Outdated);
    }
    if !open.options.contains(&new.option) {
        return Err(DecisionError::UnknownOption(new.option.clone()));
    }
    changed(store::answer(&mut *db, decision, person, &new.option, &new.reason).await?)?;
    if let (SubjectColumn::Question, Some(issue)) = (open.subject, open.issue) {
        issues::forget_failures(db, issue.into()).await?;
    }
    let product = ProductName::parse(&open.product)?;
    let fact = Answered {
        subject: open.subject,
    };
    change
        .record(entry(caller.into(), &product, decision, fact))?
        .save()
        .await?;
    Ok(())
}

/// Stops or continues all new work and merges of a product.
///
/// # Errors
///
/// Returns an error when an agent could have asked for it, or the reason is missing.
pub async fn pause(
    pool: &PgPool,
    caller: Caller,
    product: &ProductName,
    is_paused: bool,
    reason: &str,
) -> Result<(), DecisionError> {
    let person = caller.answers()?;
    if reason.trim().is_empty() {
        return Err(DecisionError::NoReason);
    }
    let new = NewQuestion {
        product,
        subject: SubjectColumn::Pause,
        goal: None,
        issue: None,
        run: None,
        version: "pause".to_owned(),
        question: "Should all new work and merges of this product stop?",
        options: YES_OR_NO,
    };

    let mut change = Change::begin(pool).await?;
    let db = change.connection();
    let decision = store::insert(&mut *db, &new, person)
        .await?
        .ok_or(DecisionError::Outdated)?;
    let option = if is_paused { "yes" } else { "no" };
    changed(store::answer(db, decision, person, option, reason).await?)?;
    let fact = Answered {
        subject: SubjectColumn::Pause,
    };
    change
        .record(entry(caller.into(), product, decision, fact))?
        .save()
        .await?;
    Ok(())
}

impl<'a> NewQuestion<'a> {
    fn new(product: &'a ProductName, about: &Saved, question: &Question) -> Self {
        let of_issue = Self {
            product,
            subject: SubjectColumn::Question,
            goal: None,
            issue: Some(about.id),
            run: None,
            version: format!("attempt {}", about.issue.attempt),
            question: "This issue went back too often. Should the factory go on?",
            options: &["go on"],
        };
        match question {
            Question::Approve(Unapproved {
                approval, version, ..
            }) => {
                let approved = Self {
                    version: version.as_str().to_owned(),
                    options: YES_OR_NO,
                    ..of_issue
                };
                match approval {
                    // One yes to a goal serves all of its issues.
                    Approval::Goal => Self {
                        subject: SubjectColumn::Goal,
                        goal: about.goal,
                        issue: None,
                        question: "Do you want this goal as it is now?",
                        ..approved
                    },
                    Approval::MapChange => Self {
                        subject: SubjectColumn::MapChange,
                        question: "Can this issue change the map of the product?",
                        ..approved
                    },
                    Approval::Merge => Self {
                        subject: SubjectColumn::Merge,
                        question: "Can these commits go to main?",
                        ..approved
                    },
                }
            }
            Question::Help(gap) => match gap {
                Gap::Failed(run) | Gap::Stuck(run) | Gap::MapUnchanged(run) | Gap::Open(run) => {
                    Self {
                        run: Some(*run),
                        version: run.uuid().to_string(),
                        question: "The factory cannot solve alone what stopped this run. Should it try again?",
                        options: &["try again"],
                        ..of_issue
                    }
                }
                Gap::TooManyAttempts
                | Gap::Blocked(_)
                | Gap::NothingPlanned
                | Gap::Unapproved(_)
                | Gap::Outdated
                | Gap::Missing(_)
                | Gap::UnknownMain(_)
                | Gap::Busy(_) => of_issue,
            },
        }
    }
}

fn entry<F>(actor: Actor, product: &ProductName, decision: DecisionId, fact: F) -> Entry<F> {
    Entry {
        actor,
        product: product.clone(),
        subject: format!("decision/{}", decision.uuid()),
        fact,
    }
}
