use std::collections::BTreeSet;

use api::goals::{Criterion, GoalEdit, GoalText, NewGoal};
use kernel::{
    actors::Caller,
    products::{InvalidProductName, ProductName},
};
use serde::Serialize;
use sqlx::PgPool;
use thiserror::Error;
use uuid::Uuid;

use super::{Goal, store};
use crate::{
    history::{Change, Entry, Fact},
    keys::Key as _,
};

#[derive(Debug, Error)]
pub enum GoalError {
    #[error("goal {0} does not exist")]
    NotFound(i32),
    #[error(transparent)]
    InvalidProduct(#[from] InvalidProductName),
    #[error(
        "a goal needs an outcome, a reason and criteria, and each criterion needs a text and a way to check it"
    )]
    Incomplete,
    #[error("the criterion `{0}` is there twice")]
    Repeated(String),
    #[error(
        "`{0}` is new or means something else, so its revision is 1 in a new goal, and else one more than the edit that you read"
    )]
    WrongRevision(String),
    #[error("only a person on the web page can say that the new words of `{0}` mean the same")]
    Reworded(String),
    #[error("a run cannot change a goal")]
    NotAllowed,
    #[error("the goal changed after you read it")]
    Outdated,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

#[derive(Serialize)]
struct Created {
    id: Uuid,
}

impl Fact for Created {
    const NAME: &'static str = "goal.created";
    const VERSION: i32 = 1;
}

#[derive(Serialize)]
struct Edited {
    edit: i32,
}

impl Fact for Edited {
    const NAME: &'static str = "goal.edited";
    const VERSION: i32 = 1;
}

/// Saves a new goal. Whoever creates it owns it, and is asked to approve it later.
///
/// # Errors
///
/// Returns an error when the goal is not whole or the caller is a run.
pub async fn create(pool: &PgPool, caller: Caller, new: &NewGoal) -> Result<Goal, GoalError> {
    let owner = match caller {
        Caller::Web(person) | Caller::Geo(person) => person,
        Caller::Run(_) => return Err(GoalError::NotAllowed),
    };
    let product = ProductName::parse(&new.product.0)?;
    check(&new.text)?;
    check_revisions(&[], &new.text.criteria, 1, false)?;

    let mut change = Change::begin(pool).await?;
    let goal = store::insert(change.connection(), &product, owner, &new.text).await?;
    let created = Created { id: goal.id.uuid() };
    let entry = entry(caller, product, goal.number, created);
    change.record(entry)?.save().await?;
    Ok(goal)
}

/// Saves new words for a goal. A new meaning needs a new yes, because it has another
/// version.
///
/// # Errors
///
/// Returns an error when the goal is not whole, changed since the caller read it, or gets
/// a change that the caller may not make.
pub async fn edit(
    pool: &PgPool,
    caller: Caller,
    number: i32,
    new: GoalEdit,
) -> Result<Goal, GoalError> {
    let may_reword = match caller {
        Caller::Web(_) => true,
        Caller::Geo(_) => false,
        Caller::Run(_) => return Err(GoalError::NotAllowed),
    };
    check(&new.text)?;

    let mut change = Change::begin(pool).await?;
    let old = store::lock(change.connection(), number)
        .await?
        .ok_or(GoalError::NotFound(number))?;
    if new.edit != old.edit {
        return Err(GoalError::Outdated);
    }
    let next = old.edit.saturating_add(1);
    check_revisions(&old.text.criteria, &new.text.criteria, next, may_reword)?;
    let edit = store::update(change.connection(), old.id, new.edit, &new.text)
        .await?
        .ok_or(GoalError::Outdated)?;
    let product = ProductName::parse(&old.product)?;
    change
        .record(entry(caller, product, number, Edited { edit }))?
        .save()
        .await?;
    Ok(Goal {
        edit,
        text: new.text,
        ..old
    })
}

fn check(text: &GoalText) -> Result<(), GoalError> {
    let is_blank = |words: &String| words.trim().is_empty();
    let is_unusable = |criterion: &Criterion| {
        [&criterion.id, &criterion.text, &criterion.check]
            .into_iter()
            .any(is_blank)
    };
    if is_blank(&text.outcome)
        || is_blank(&text.why)
        || text.criteria.is_empty()
        || text.criteria.iter().any(is_unusable)
    {
        return Err(GoalError::Incomplete);
    }
    let mut seen = BTreeSet::new();
    match text.criteria.iter().find(|one| !seen.insert(&one.id)) {
        Some(repeated) => Err(GoalError::Repeated(repeated.id.clone())),
        None => Ok(()),
    }
}

/// A yes and a proof stay valid while the revision stays the same. So an agent cannot
/// change the words under it. A new meaning takes the number of the edit that makes it, so
/// no revision comes back, even when a criterion was gone in between.
fn check_revisions(
    before: &[Criterion],
    after: &[Criterion],
    edit: i32,
    may_reword: bool,
) -> Result<(), GoalError> {
    for new in after {
        let same_meaning = |old: &&Criterion| old.id == new.id && old.revision == new.revision;
        match before.iter().find(same_meaning) {
            Some(old) if old == new || may_reword => {}
            Some(_) => return Err(GoalError::Reworded(new.id.clone())),
            None if i64::from(new.revision) == i64::from(edit) => {}
            None => return Err(GoalError::WrongRevision(new.id.clone())),
        }
    }
    Ok(())
}

fn entry<F>(caller: Caller, product: ProductName, number: i32, fact: F) -> Entry<F> {
    Entry {
        actor: caller.into(),
        product,
        subject: format!("goal/{number}"),
        fact,
    }
}
