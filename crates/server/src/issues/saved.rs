//! Everything that is saved about one issue, as the kernel judges it.

use std::collections::BTreeSet;

use api::{
    changes::Covered,
    maps::{self, MapDifference},
};
use kernel::{
    approvals::{Answered, Owners, Version},
    ids::{IssueId, PersonId},
    issues::{self, Basis, OwnerAccess, Proving},
    products::ProductName,
    repos::Repo,
};
use sqlx::PgConnection;

use super::{
    setup::proof_of,
    store::{self, Row},
};
use crate::{
    authorization::has_role,
    decisions,
    documents::VersionNumber,
    goals::{self, Goal},
    keys::KeyColumn,
    numbers::IssueNumber,
    products::Product,
    runs,
    setups::ProofKind,
    wire,
};

pub(crate) struct Saved {
    pub(crate) id: IssueId,
    pub(crate) number: IssueNumber,
    pub(crate) product: ProductName,
    pub(crate) goal: Option<Goal>,
    pub(crate) issue: issues::Issue,
    /// See [`Self::setup`].
    pub(super) setup: Option<VersionNumber>,
}

/// Reads the issue and keeps everybody else from changing it until the end of the
/// transaction. So what the kernel decides about it is still true when it is saved.
pub(crate) async fn lock(
    db: &mut PgConnection,
    product: &Product,
    number: IssueNumber,
) -> sqlx::Result<Option<Saved>> {
    let Some(row) = store::lock(&mut *db, &product.name, number).await? else {
        return Ok(None);
    };
    let id = IssueId::from(row.id);
    let goal = match row.goal {
        Some(goal) => goals::find(&mut *db, goal.into()).await?,
        None => None,
    };
    let answers = decisions::answers(&mut *db, Some(id), goal.as_ref().map(|goal| goal.id)).await?;
    let owner = PersonId::from(row.owner);

    let issue = issues::Issue {
        state: row.state.into(),
        attempt: count(row.attempt)?,
        failures: count(row.failures)?,
        returns: count(row.returns)?,
        owner,
        owner_access: owner_access(&mut *db, product, owner).await?,
        covers: wire::covered(&current_covers(&row.covers, goal.as_ref())),
        repos: row.repos.iter().cloned().map(Repo::from).collect(),
        blocked_by: store::open_blockers(&mut *db, id).await?,
        map: map_approval(
            row.map_change.as_deref(),
            &row.map_owners,
            owner,
            answers.map,
        )?,
        goal: goal
            .as_ref()
            .map(|goal| goal_approval(goal, answers.goal))
            .transpose()?,
        merge_answers: answers.merge,
        builder: row.builder.into(),
        proving: proving(&mut *db, product, &row, id).await?,
        deployed: product.live_address.is_some(),
        paused: decisions::is_paused(&mut *db, &product.name).await?,
        undecided: answers.undecided,
        retried: answers.retried,
        faults: answers.faults,
        runs: runs::of_issue(db, id).await?,
    };
    Ok(Some(Saved {
        id,
        number,
        product: product.name.clone(),
        goal,
        issue,
        setup: row.setup,
    }))
}

/// What the plan covers is saved with the meaning that it had then.
async fn proving(
    db: &mut PgConnection,
    product: &Product,
    row: &Row,
    issue: IssueId,
) -> sqlx::Result<Proving> {
    match proof_of(&mut *db, &product.name, row.setup).await? {
        ProofKind::HiddenChecks => return Ok(Proving::HiddenChecks),
        ProofKind::RepoChecks => {}
    }
    let Some(texts) = runs::texts_of_plan(&mut *db, issue).await? else {
        return Ok(Proving::RepoChecks { planned_for: None });
    };
    let interface = match texts.goal {
        Some((goal, version)) => Some(goals::interface_at(db, goal, version).await?),
        None => None,
    };
    Ok(Proving::RepoChecks {
        planned_for: Some(Basis {
            covers: wire::covered(&row.covers),
            interface: interface.map(Version::new),
        }),
    })
}

/// The roles stay as they are until the end of the transaction, so no run starts for a
/// person who lost theirs a moment ago.
async fn owner_access(
    db: &mut PgConnection,
    product: &Product,
    owner: PersonId,
) -> sqlx::Result<OwnerAccess> {
    if has_role(&mut *db, owner, &product.name).await? {
        return Ok(OwnerAccess::Kept);
    }
    let can_take = has_role(db, product.owner, &product.name).await?;
    Ok(OwnerAccess::Lost {
        successor: can_take.then_some(product.owner),
    })
}

/// The issue names its criteria, and the goal says what they mean now. So a new meaning
/// makes the hidden checks outdated, and a criterion that is gone is not proven any more.
pub(crate) fn current_covers(planned: &[Covered], goal: Option<&Goal>) -> Vec<Covered> {
    let now = |covered: &Covered| match covered {
        Covered::Promise { .. } => Some(covered.clone()),
        Covered::Criterion { id, .. } => Some(Covered::Criterion {
            id: id.clone(),
            revision: goal?.criterion(id)?.revision,
        }),
    };
    planned.iter().filter_map(now).collect()
}

/// A number that Postgres never lets go below zero.
pub(super) fn count(number: i32) -> sqlx::Result<u32> {
    u32::try_from(number).map_err(|error| sqlx::Error::Decode(error.into()))
}

pub(super) fn goal_approval(goal: &Goal, answers: Vec<Answered>) -> sqlx::Result<issues::Goal> {
    Ok(issues::Goal {
        version: goal.version()?,
        interface: Version::new(goal.text.interface.clone()),
        owners: Owners::new(goal.owner, []),
        answers,
    })
}

/// Until core has read the owners from the map, the owner of the issue answers for them.
pub(super) fn map_approval(
    change: Option<&Vec<MapDifference>>,
    owners: &[KeyColumn],
    owner: PersonId,
    answers: Vec<Answered>,
) -> sqlx::Result<issues::MapApproval> {
    let planned = match change {
        Some(change) => maps::version(change).map_err(|error| sqlx::Error::Decode(error.into()))?,
        None => None,
    };
    let owners: BTreeSet<_> = owners.iter().copied().map(PersonId::from).collect();
    let first = owners.first().copied().unwrap_or(owner);
    Ok(issues::MapApproval {
        planned: planned.map(Version::new),
        owners: Owners::new(first, owners),
        answers,
    })
}
