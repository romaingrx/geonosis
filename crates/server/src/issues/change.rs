//! What a person needs to decide on the change of an issue.

use std::slice;

use api::{
    changes::{self, ChangeDetails, ChangeProof, Cover, Covered, Description},
    decisions::OpenDecision,
};
use kernel::{
    gates::wanted,
    ids::PersonId,
    issues::IssueState,
    proofs::{Proof, proof},
    runs::Run,
};
use sqlx::PgConnection;

use super::{
    Issue, Issues,
    description::{description, document},
    saved::{count, current_covers, goal_approval, map_approval},
    service::IssueError,
    setup, store,
};
use crate::{
    comments,
    context::Reader,
    conversations::Conversations,
    decisions::{self, Needed},
    goals::{self, Goal},
    keys::Key as _,
    numbers::IssueNumber,
    runs,
    setups::ProofKind,
    wire,
};

/// What is saved about the change of an issue.
pub(super) struct Loaded {
    issue: Issue,
    plan: store::Planned,
    goal: Option<Goal>,
    attempt: u32,
    /// From old to new.
    runs: Vec<Run>,
}

impl Issues {
    pub(super) async fn change(
        &self,
        number: IssueNumber,
        conversations: &Conversations,
    ) -> Result<ChangeDetails, IssueError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        let issue = store::find(&mut *db, reader, number)
            .await?
            .ok_or(IssueError::NotFound(number))?;
        let loaded = Loaded::read(&mut db, issue).await?;

        let proof = loaded.proof();
        let found_map = match &proof {
            Some(proof) => Some(runs::found_map(&mut *db, proof.run).await?),
            None => None,
        };
        let goal_id = loaded.goal.as_ref().map(|goal| goal.id);
        let needed = loaded.needed()?;
        let about = loaded.about();
        let decisions =
            decisions::details(&mut db, reader, &about, goal_id, &needed, &loaded.runs).await?;
        let comments = comments::of_issue(&mut db, loaded.issue.id).await?;
        let runs = runs::details(&mut *db, conversations, &loaded.runs, &about).await?;

        let goal = match &loaded.goal {
            Some(goal) => Some(goals::details(&mut db, goal).await?),
            None => None,
        };

        let description = description(&mut *db, loaded.issue.id).await?;

        let owner = PersonId::from(loaded.plan.owner);
        let product = &loaded.issue.product;
        let proof_kind = setup::proof_of(&mut db, product, loaded.plan.setup).await?;
        let setup = setup::details(&mut db, reader, &loaded.issue, owner, loaded.plan.setup);
        let setup = setup.await?;

        Ok(ChangeDetails {
            proof_kind: match proof_kind {
                ProofKind::HiddenChecks => changes::ProofKind::HiddenChecks,
                ProofKind::RepoChecks => changes::ProofKind::RepoChecks,
            },
            setup,
            description: Description {
                document: document(loaded.issue.id).uuid(),
                number: description.number.get(),
                text: description.content.text,
            },
            covers: loaded.covers(proof.as_ref()),
            proof: proof.zip(found_map).map(|(proof, map)| ChangeProof {
                code: wire::code(&proof.change.head()),
                map,
            }),
            goal,
            planned_map: loaded.plan.map_change.map_or_default(|map| map.0),
            decisions,
            runs,
            comments: comments.into_values().map(Into::into).collect(),
        })
    }
}

impl Loaded {
    pub(super) async fn read(db: &mut PgConnection, issue: Issue) -> sqlx::Result<Self> {
        let plan = store::planned(&mut *db, issue.id).await?;
        let goal = match plan.goal() {
            Some(goal) => goals::read(&mut *db, goal).await?,
            None => None,
        };
        Ok(Self {
            attempt: count(plan.attempt)?,
            runs: runs::of_issue(db, issue.id).await?,
            issue,
            plan,
            goal,
        })
    }

    /// What it still asks the reader, from old to new.
    pub(super) async fn open_decisions(
        self,
        db: &mut PgConnection,
        reader: Reader,
    ) -> sqlx::Result<Vec<OpenDecision>> {
        let needed = self.needed()?;
        let goal = self.goal.as_ref().map(|goal| goal.id);
        let id = self.issue.id;
        decisions::open(db, reader, id, goal, &needed, &self.issue.into()).await
    }

    fn proof(&self) -> Option<Proof<'_>> {
        proof(&self.runs, self.attempt)
    }

    const fn about(&self) -> runs::About<'_> {
        runs::About {
            issue: self.issue.id,
            number: self.issue.number,
            product: &self.issue.product,
            state: self.issue.state,
        }
    }

    /// The answers that the change still waits for.
    fn needed(&self) -> sqlx::Result<Needed> {
        if self.issue.state == IssueState::Closed {
            return Ok(Needed::Nothing);
        }
        let owner = PersonId::from(self.plan.owner);
        let goal = self.goal.as_ref();
        let goal = goal
            .map(|goal| goal_approval(goal, Vec::new()))
            .transpose()?;
        let change = self.plan.map_change.as_deref();
        let map = map_approval(change, &self.plan.map_owners, owner, Vec::new())?;
        Ok(Needed::HelpAnd(wanted(
            goal.as_ref(),
            &map,
            owner,
            &self.runs,
            self.attempt,
        )))
    }

    fn covers(&self, proof: Option<&Proof<'_>>) -> Vec<Cover> {
        let is_proven = |covered: &Covered| {
            proof.is_some_and(|proof| {
                proof
                    .covers
                    .is_some_and(|proven| wire::covered(slice::from_ref(covered)).is_subset(proven))
            })
        };
        let goal = self.goal.as_ref();
        current_covers(&self.plan.covers, goal)
            .iter()
            .filter_map(|covered| cover(covered, goal, is_proven(covered)))
            .collect()
    }
}

/// None for a criterion that its goal does not have any more.
fn cover(covered: &Covered, goal: Option<&Goal>, is_proven: bool) -> Option<Cover> {
    let (text, check) = match covered {
        Covered::Promise { text, .. } => (text, None),
        Covered::Criterion { id, .. } => {
            let criterion = goal?.criterion(id)?;
            (&criterion.text, Some(criterion.check.clone()))
        }
    };
    Some(Cover {
        covered: covered.clone(),
        text: text.clone(),
        check,
        is_proven,
    })
}
