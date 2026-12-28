//! Everything that is saved about one issue, as the kernel judges it.

use std::collections::BTreeSet;

use api::{changes::Covered, maps};
use kernel::{
    approvals::{Owners, Version},
    ids::{GoalId, IssueId, PersonId},
    issues,
    repos::Repo,
};
use sqlx::PgConnection;

use super::store::{self, Row};
use crate::{
    decisions,
    goals::{self, Goal},
    keys::Key as _,
    products::Product,
    runs, wire,
};

pub(crate) struct Saved {
    pub(crate) id: IssueId,
    pub(crate) number: i32,
    pub(crate) goal: Option<GoalId>,
    pub(crate) issue: issues::Issue,
}

/// Reads the issue and keeps everybody else from changing it until the end of the
/// transaction. So what the kernel decides about it is still true when it is saved.
pub(crate) async fn lock(
    db: &mut PgConnection,
    product: &Product,
    number: i32,
) -> sqlx::Result<Option<Saved>> {
    let Some(row) = store::lock(&mut *db, &product.name, number).await? else {
        return Ok(None);
    };
    let id = IssueId::from(row.id);
    let goal = match row.goal {
        Some(goal) => goals::find(&mut *db, goal.into()).await?,
        None => None,
    };
    let answers = decisions::answers(&mut *db, id, goal.as_ref().map(|goal| goal.id)).await?;
    let owner = PersonId::from(row.owner);

    let issue = issues::Issue {
        state: row.state.into(),
        attempt: count(row.attempt)?,
        failures: count(row.failures)?,
        returns: count(row.returns)?,
        owner,
        covers: wire::covered(&covers(&row, goal.as_ref())),
        repos: repos(&row)?,
        blocked_by: store::open_blockers(&mut *db, id).await?,
        map: issues::MapApproval {
            planned: map_change(&row)?,
            owners: map_owners(&row, owner),
            answers: answers.map,
        },
        goal: goal
            .as_ref()
            .map(|goal| {
                Ok::<_, sqlx::Error>(issues::Goal {
                    version: goal.version()?,
                    interface: Version::new(goal.text.interface.clone()),
                    owners: Owners::new(goal.owner, []),
                    answers: answers.goal,
                })
            })
            .transpose()?,
        merge_answers: answers.merge,
        builder: row.builder.into(),
        deployed: product.live_address.is_some(),
        paused: decisions::is_paused(&mut *db, &product.name).await?,
        undecided: answers.undecided,
        retried: answers.retried,
        runs: runs::of_issue(db, id).await?,
    };
    Ok(Some(Saved {
        id,
        number,
        goal: goal.map(|goal| goal.id),
        issue,
    }))
}

/// The issue names its criteria, and the goal says what they mean now. So a new meaning
/// makes the hidden checks outdated, and a criterion that is gone is not proven any more.
fn covers(row: &Row, goal: Option<&Goal>) -> Vec<Covered> {
    let now = |covered: &Covered| match covered {
        Covered::Promise { .. } => Some(covered.clone()),
        Covered::Criterion { id, .. } => Some(Covered::Criterion {
            id: id.clone(),
            revision: goal?.revision(id)?,
        }),
    };
    row.covers.iter().filter_map(now).collect()
}

fn repos(row: &Row) -> sqlx::Result<Vec<Repo>> {
    row.repos
        .iter()
        .map(|repo| Repo::parse(repo).map_err(|error| sqlx::Error::Decode(error.into())))
        .collect()
}

fn map_change(row: &Row) -> sqlx::Result<Option<Version>> {
    let Some(change) = &row.map_change else {
        return Ok(None);
    };
    let version = maps::version(change).map_err(|error| sqlx::Error::Decode(error.into()))?;
    Ok(version.map(Version::new))
}

/// Until core has read the owners from the map, the owner of the issue answers for them.
fn map_owners(row: &Row, owner: PersonId) -> Owners {
    let owners: BTreeSet<_> = row
        .map_owners
        .iter()
        .copied()
        .map(PersonId::from_uuid)
        .collect();
    match owners.first() {
        Some(first) => Owners::new(*first, owners),
        None => Owners::new(owner, []),
    }
}

fn count(number: i32) -> sqlx::Result<u32> {
    u32::try_from(number).map_err(|error| sqlx::Error::Decode(error.into()))
}
