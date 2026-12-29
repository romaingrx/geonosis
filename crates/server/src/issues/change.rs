//! What a person needs to decide on the change of an issue.

use std::{collections::BTreeSet, slice};

use api::changes::{ChangeDetails, ChangeGoal, ChangeProof, Cover, Covered};
use kernel::{
    approvals::{Owners, Version},
    criteria,
    gates::{Approval, Unapproved, can_still_be_refused},
    ids::PersonId,
    issues::IssueState,
    proofs::proof,
    repos::Change,
    runs::built,
};

use super::{
    Issues,
    saved::{covers, map_change, map_owners},
    service::IssueError,
    store::{self, Planned},
};
use crate::{
    decisions::{self, Needed},
    goals::{self, Goal},
    numbers::IssueNumber,
    runs, wire,
};

impl Issues {
    pub(super) async fn change(&self, number: IssueNumber) -> Result<ChangeDetails, IssueError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let issue = store::find(&mut *db, reader, number)
            .await?
            .ok_or(IssueError::NotFound(number))?;
        let planned = store::planned(&mut *db, issue.id).await?;
        let goal = match planned.goal {
            Some(goal) => goals::read(&mut db, goal.into()).await?,
            None => None,
        };
        let runs = runs::of_issue(&mut *db, issue.id).await?;
        let attempt = wire::count(planned.attempt)?;
        let proof = proof(&runs, attempt);
        let nothing = BTreeSet::new();
        let proven = proof.map_or(&nothing, |proof| proof.covers);

        let needed = if issue.state == IssueState::Closed {
            Needed::Nothing
        } else if can_still_be_refused(&runs, attempt) {
            let found = proof.and_then(|proof| proof.map);
            let change = built(&runs, attempt);
            Needed::Yes(approvals(&planned, goal.as_ref(), found, change.as_ref())?)
        } else {
            Needed::Yes(Vec::new())
        };

        Ok(ChangeDetails {
            covers: covers(&planned.covers, goal.as_ref())
                .iter()
                .filter_map(|one| cover(one, goal.as_ref(), proven))
                .collect(),
            planned_map: planned.map_change.map_or_default(|map| map.0),
            proof: match proof {
                Some(proof) => Some(ChangeProof {
                    code: wire::code(&proof.change.head),
                    map: runs::found_map(&mut *db, proof.run).await?,
                }),
                None => None,
            },
            decisions: decisions::details(
                &mut *db,
                issue.id,
                goal.as_ref().map(|goal| goal.id),
                &needed,
            )
            .await?,
            runs: runs::details(
                &mut *db,
                &runs,
                &runs::About {
                    issue: issue.id,
                    number,
                    product: &issue.product,
                    is_closed: issue.state == IssueState::Closed,
                },
            )
            .await?,
            goal: goal.map(|goal| ChangeGoal {
                number: goal.number.get(),
                outcome: goal.text.outcome,
                why: goal.text.why,
            }),
        })
    }
}

/// Each version that the gates of the issue ask a yes for now, and from whom.
fn approvals(
    planned: &Planned,
    goal: Option<&Goal>,
    found: Option<&Version>,
    built: Option<&Change>,
) -> sqlx::Result<Vec<Unapproved>> {
    let from = |approval, version: Version, owners: Owners| Unapproved {
        approval,
        owners: owners.unapproved(&version, &[]),
        version,
    };
    let owner = PersonId::from(planned.owner);
    let map_owners = map_owners(&planned.map_owners, owner);
    let mut all = Vec::new();
    if let Some(goal) = goal {
        let owners = Owners::new(goal.owner, []);
        all.push(from(Approval::Goal, goal.version()?, owners));
    }
    let maps = map_change(planned.map_change.as_deref())?.into_iter();
    all.extend(
        maps.chain(found.cloned())
            .map(|version| from(Approval::MapChange, version, map_owners.clone())),
    );
    all.extend(built.map(|change| from(Approval::Merge, change.version(), map_owners.and(owner))));
    Ok(all)
}

/// None for a criterion that its goal does not have any more.
fn cover(
    covered: &Covered,
    goal: Option<&Goal>,
    proven: &BTreeSet<criteria::Covered>,
) -> Option<Cover> {
    let is_proven = wire::covered(slice::from_ref(covered)).is_subset(proven);
    Some(match covered {
        Covered::Promise { id, text } => Cover {
            id: id.clone(),
            text: text.clone(),
            check: None,
            is_proven,
        },
        Covered::Criterion { id, .. } => {
            let criterion = goal?.criterion(id)?;
            Cover {
                id: id.clone(),
                text: criterion.text.clone(),
                check: Some(criterion.check.clone()),
                is_proven,
            }
        }
    })
}
