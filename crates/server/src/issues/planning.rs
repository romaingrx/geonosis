//! The details that a planner hands in for an issue.

use std::collections::BTreeSet;

use api::{changes::Covered, issues::IssuePlan, repos::RepoName};
use kernel::{ids::IssueId, repos::Repo};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    IssueFact,
    store::{self, PlanColumns},
};
use crate::{
    goals::{self, Goal},
    history::Entry,
    maps::{self, InvalidName},
    numbers::IssueNumber,
    products::Product,
};

#[derive(Debug, Error)]
pub enum InvalidPlan {
    #[error("a plan covers something and changes a repo")]
    Empty,
    #[error("the goal does not have the criterion `{0}` in this meaning")]
    UnknownCriterion(String),
    #[error("the promise `{0}` is not in the map")]
    UnknownPromise(String),
    #[error("`{0}` is not a repo of this product")]
    UnknownRepo(String),
    #[error("the repo `{0}` is there twice")]
    Repeated(String),
    #[error("issue {0} does not exist in this product")]
    UnknownIssue(IssueNumber),
    #[error(transparent)]
    Map(#[from] InvalidName),
    #[error("the issue would wait for itself")]
    Circular,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// A planner is an agent, so nothing in a plan is true before it is checked here.
pub(crate) struct Plan(pub(crate) IssuePlan);

impl Plan {
    pub(crate) async fn save(
        &self,
        db: &mut PgConnection,
        product: &Product,
        issue: IssueId,
        fact: &IssueFact,
    ) -> Result<Entry, InvalidPlan> {
        if self.0.covers.is_empty() || self.0.repos.is_empty() {
            return Err(InvalidPlan::Empty);
        }
        let goal = match store::lock_goal(&mut *db, issue).await? {
            Some(goal) => goals::find(&mut *db, goal).await?,
            None => None,
        };
        self.check_covers(goal.as_ref())?;
        maps::check_names(&self.0.map_change)?;
        let columns = PlanColumns {
            covers: &self.0.covers,
            repos: self.find_repos(product)?,
            map_change: Some(&*self.0.map_change).filter(|change| !change.is_empty()),
        };
        let number = store::plan(&mut *db, issue, &columns).await?;

        store::lock_blockers(&mut *db, &product.name).await?;
        store::clear_blockers(&mut *db, issue).await?;
        for blocker in self.0.blocked_by.iter().copied().map(IssueNumber::new) {
            if !store::block(&mut *db, issue, &product.name, blocker).await? {
                return Err(InvalidPlan::UnknownIssue(blocker));
            }
        }
        if store::waits_for_itself(db, issue).await? {
            return Err(InvalidPlan::Circular);
        }
        Ok(Entry::new(&product.name, number, fact)?)
    }

    fn check_covers(&self, goal: Option<&Goal>) -> Result<(), InvalidPlan> {
        for covered in &self.0.covers {
            match covered {
                Covered::Criterion { id, revision } => {
                    if goal
                        .and_then(|goal| goal.criterion(id))
                        .map(|one| one.revision)
                        != Some(*revision)
                    {
                        return Err(InvalidPlan::UnknownCriterion(id.clone()));
                    }
                }
                // Core cannot read the map yet, and an agent could invent the promise.
                Covered::Promise { id, .. } => {
                    return Err(InvalidPlan::UnknownPromise(id.clone()));
                }
            }
        }
        Ok(())
    }

    fn find_repos<'p>(&self, product: &'p Product) -> Result<Vec<&'p Repo>, InvalidPlan> {
        let mut found = BTreeSet::new();
        self.0
            .repos
            .iter()
            .map(|RepoName(name)| {
                let repo = product
                    .repos
                    .iter()
                    .find(|repo| repo.as_str() == name)
                    .ok_or_else(|| InvalidPlan::UnknownRepo(name.clone()))?;
                if found.insert(repo) {
                    Ok(repo)
                } else {
                    Err(InvalidPlan::Repeated(name.clone()))
                }
            })
            .collect()
    }
}
