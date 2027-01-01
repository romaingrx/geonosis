use api::{changes::Covered, comments::CommentPart, maps::MapDifference};

use crate::{
    goals::Goal,
    issues::{Planned, current_covers},
};

/// The parts that an issue has now.
pub(crate) struct Parts {
    covers: Vec<Covered>,
    map: Vec<MapDifference>,
}

impl Parts {
    /// What its change has to do.
    pub(crate) fn of_change(planned: &Planned, goal: Option<&Goal>) -> Self {
        Self {
            covers: current_covers(&planned.covers, goal),
            map: planned.map_change.as_deref().cloned().unwrap_or_default(),
        }
    }

    /// Also every criterion of its goal, because a plan can still pick it.
    pub(crate) fn of_issue(planned: &Planned, goal: Option<&Goal>) -> Self {
        let mut parts = Self::of_change(planned, goal);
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
        }
    }

    /// The same criterion or promise with other words.
    pub(crate) fn has_another_version(&self, part: &CommentPart) -> bool {
        match part {
            CommentPart::Cover { cover } => {
                !self.covers.contains(cover) && self.covers.iter().any(|one| is_same(one, cover))
            }
            CommentPart::MapChange { .. } => false,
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
