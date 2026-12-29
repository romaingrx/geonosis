//! The details that a planner hands in for an issue.

use std::collections::BTreeSet;

use api::{changes::Covered, maps::MapDifference, repos::RepoName};
use kernel::{ids::IssueId, repos::Repo};
use sqlx::PgConnection;
use thiserror::Error;

use super::{
    Planned,
    store::{self, PlanColumns},
};
use crate::{
    goals::{self, Goal},
    history::{Entry, Subject},
    numbers::{GoalNumber, IssueNumber},
    products::Product,
};

#[derive(Debug, Error)]
pub enum InvalidPlan {
    #[error("goal {0} does not exist in this product")]
    UnknownGoal(GoalNumber),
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
    #[error("the issue would wait for itself")]
    Circular,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// A planner is an agent, so nothing in a plan is true before it is checked here.
pub(crate) struct Plan<'a> {
    pub(crate) goal: Option<GoalNumber>,
    pub(crate) covers: &'a [Covered],
    pub(crate) repos: &'a [RepoName],
    pub(crate) map_change: &'a [MapDifference],
    pub(crate) blocked_by: Vec<IssueNumber>,
}

impl Plan<'_> {
    pub(crate) async fn save(
        &self,
        db: &mut PgConnection,
        product: &Product,
        issue: IssueId,
        fact: &Planned,
    ) -> Result<Entry, InvalidPlan> {
        let goal = self.find_goal(db, product).await?;
        self.check_covers(goal.as_ref())?;
        let columns = PlanColumns {
            goal: goal.map(|goal| goal.id),
            covers: self.covers,
            repos: self.find_repos(product)?,
            map_change: Some(self.map_change).filter(|change| !change.is_empty()),
        };
        let number = store::plan(&mut *db, issue, &columns).await?;

        store::lock_blockers(&mut *db, &product.name).await?;
        store::clear_blockers(&mut *db, issue).await?;
        for blocker in &self.blocked_by {
            if !store::block(&mut *db, issue, &product.name, *blocker).await? {
                return Err(InvalidPlan::UnknownIssue(*blocker));
            }
        }
        if store::waits_for_itself(db, issue).await? {
            return Err(InvalidPlan::Circular);
        }
        Ok(Entry::new(&product.name, Subject::Issue(number), fact)?)
    }

    async fn find_goal(
        &self,
        db: &mut PgConnection,
        product: &Product,
    ) -> Result<Option<Goal>, InvalidPlan> {
        let Some(number) = self.goal else {
            return Ok(None);
        };
        goals::find_by_number(db, &product.name, number)
            .await?
            .ok_or(InvalidPlan::UnknownGoal(number))
            .map(Some)
    }

    fn check_covers(&self, goal: Option<&Goal>) -> Result<(), InvalidPlan> {
        for covered in self.covers {
            match covered {
                Covered::Criterion { id, revision } => {
                    if goal.and_then(|goal| goal.revision(id)) != Some(*revision) {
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
        self.repos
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
