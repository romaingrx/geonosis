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
}
