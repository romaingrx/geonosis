//! The details that a planner hands in for an issue.

use std::collections::BTreeSet;

use api::{changes::Covered, maps::MapDifference, repos::RepoName};
use kernel::ids::{GoalId, IssueId};
use sqlx::PgConnection;
use thiserror::Error;

use super::store::{self, Planned};
use crate::{goals, products::Product};

#[derive(Debug, Error)]
pub enum InvalidPlan {
    #[error("goal {0} does not exist in this product")]
    UnknownGoal(i32),
    #[error("the goal does not have the criterion `{0}` in this meaning")]
    UnknownCriterion(String),
    #[error("the promise `{0}` is not in the map")]
    UnknownPromise(String),
    #[error("`{0}` is not a repo of this product")]
    UnknownRepo(String),
    #[error("the repo `{0}` is there twice")]
    Repeated(String),
    #[error("issue {0} does not exist in this product")]
    UnknownIssue(i32),
    #[error("the issue would wait for itself")]
    Circular,
    #[error("the database failed: {0}")]
    Database(#[from] sqlx::Error),
}

/// A planner is an agent, so nothing in a plan is true before it is checked here.
pub(crate) struct Plan<'a> {
    pub(crate) goal: Option<i32>,
    pub(crate) covers: &'a [Covered],
    pub(crate) repos: &'a [RepoName],
    pub(crate) map_change: &'a [MapDifference],
    pub(crate) blocked_by: &'a [i32],
}

impl Plan<'_> {
    pub(crate) async fn save(
        &self,
        db: &mut PgConnection,
        product: &Product,
        issue: IssueId,
    ) -> Result<(), InvalidPlan> {
        let goal = self.find_goal(db, product).await?;
        self.check_repos(product)?;
        let planned = Planned {
            goal,
            covers: self.covers,
            repos: self.repos.iter().map(|repo| repo.0.clone()).collect(),
            map_change: Some(self.map_change).filter(|change| !change.is_empty()),
        };
        store::plan(&mut *db, issue, &planned).await?;

        store::lock_blockers(&mut *db, &product.name).await?;
        store::clear_blockers(&mut *db, issue).await?;
        for number in self.blocked_by {
            if !store::block(&mut *db, issue, &product.name, *number).await? {
                return Err(InvalidPlan::UnknownIssue(*number));
            }
        }
        if store::waits_for_itself(db, issue).await? {
            return Err(InvalidPlan::Circular);
        }
        Ok(())
    }

    async fn find_goal(
        &self,
        db: &mut PgConnection,
        product: &Product,
    ) -> Result<Option<GoalId>, InvalidPlan> {
        let goal = match self.goal {
            Some(number) => Some(
                goals::find_by_number(db, &product.name, number)
                    .await?
                    .ok_or(InvalidPlan::UnknownGoal(number))?,
            ),
            None => None,
        };
        for covered in self.covers {
            match covered {
                Covered::Criterion { id, revision } => {
                    if goal.as_ref().and_then(|goal| goal.revision(id)) != Some(*revision) {
                        return Err(InvalidPlan::UnknownCriterion(id.clone()));
                    }
                }
                // Core cannot read the map yet, and an agent could invent the promise.
                Covered::Promise { id, .. } => {
                    return Err(InvalidPlan::UnknownPromise(id.clone()));
                }
            }
        }
        Ok(goal.map(|goal| goal.id))
    }

    fn check_repos(&self, product: &Product) -> Result<(), InvalidPlan> {
        let mut seen = BTreeSet::new();
        for RepoName(name) in self.repos {
            if !product.repos.iter().any(|repo| repo.as_str() == name) {
                return Err(InvalidPlan::UnknownRepo(name.clone()));
            }
            if !seen.insert(name) {
                return Err(InvalidPlan::Repeated(name.clone()));
            }
        }
        Ok(())
    }
}
