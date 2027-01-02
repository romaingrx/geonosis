use api::{
    changes::Covered,
    comments::{CommentPart, PassageSource},
    maps::MapDifference,
};

use kernel::{
    comments::{InvalidQuote, Quote},
    runs::Run,
};
use uuid::Uuid;

use crate::{
    goals::Goal,
    issues::{Planned, current_covers},
    keys::Key as _,
};

/// A part that a person names, which the issue may not have.
pub(crate) struct NamedPart(CommentPart);

impl NamedPart {
    pub(super) fn parse(part: CommentPart) -> Result<Self, InvalidQuote> {
        match &part {
            CommentPart::Cover { .. } | CommentPart::MapChange { .. } => {}
            CommentPart::Passage { quote, .. } => Quote {
                exact: &quote.exact,
                prefix: &quote.prefix,
                suffix: &quote.suffix,
            }
            .check()?,
        }
        Ok(Self(part))
    }

    pub(super) const fn part(&self) -> &CommentPart {
        &self.0
    }
}

/// The parts that an issue has now.
pub(crate) struct Parts {
    covers: Vec<Covered>,
    map: Vec<MapDifference>,
    /// Those that a person can quote.
    runs: Vec<Uuid>,
}

impl Parts {
    /// What its change has to do.
    pub(crate) fn of_change(planned: &Planned, goal: Option<&Goal>, runs: &[Run]) -> Self {
        Self {
            covers: current_covers(&planned.covers, goal),
            map: planned.map_change.as_deref().cloned().unwrap_or_default(),
            runs: runs
                .iter()
                .filter(|run| run.can_be_quoted())
                .map(|run| run.id.uuid())
                .collect(),
        }
    }

    /// Also every criterion of its goal, because a plan can still pick it.
    pub(crate) fn of_issue(planned: &Planned, goal: Option<&Goal>, runs: &[Run]) -> Self {
        let mut parts = Self::of_change(planned, goal, runs);
        let criteria = goal.iter().flat_map(|goal| &goal.text.criteria);
        parts.covers.extend(criteria.map(|one| Covered::Criterion {
            id: one.id.clone(),
            revision: one.revision,
        }));
        parts
    }

    pub(crate) fn has(&self, part: &CommentPart) -> bool {
        match part {
            CommentPart::Cover { cover } => self.covers.contains(cover),
            CommentPart::MapChange { difference } => self.map.contains(difference),
            CommentPart::Passage {
                source: PassageSource::Run { run },
                ..
            } => self.runs.contains(run),
        }
    }

    /// The same criterion or promise with other words.
    pub(crate) fn has_another_version(&self, part: &CommentPart) -> bool {
        match part {
            CommentPart::Cover { cover } => {
                !self.covers.contains(cover) && self.covers.iter().any(|one| is_same(one, cover))
            }
            CommentPart::MapChange { .. } | CommentPart::Passage { .. } => false,
        }
    }
}

fn is_same(one: &Covered, other: &Covered) -> bool {
    match (one, other) {
        (Covered::Criterion { id: one, .. }, Covered::Criterion { id: other, .. })
        | (Covered::Promise { id: one, .. }, Covered::Promise { id: other, .. }) => one == other,
        (Covered::Criterion { .. }, Covered::Promise { .. })
        | (Covered::Promise { .. }, Covered::Criterion { .. }) => false,
    }
}
