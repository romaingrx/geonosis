use api::{changes::Covered, maps::MapDifference};
use sqlx::types::Json;

use super::{Section, goal_sections};
use crate::{goals::Goal, issues::Planned};

pub(in crate::runs) struct Wanted {
    pub(in crate::runs) planned: Planned,
    pub(in crate::runs) goal: Option<Goal>,
}

impl Wanted {
    pub(super) fn sections(&self) -> serde_json::Result<Vec<Section>> {
        let mut sections = vec![("The change", self.planned.title.as_str().to_owned())];
        if let Some(goal) = &self.goal {
            sections.extend(goal_sections(goal));
        }
        let covered: Vec<_> = self
            .planned
            .covers
            .0
            .iter()
            .filter_map(|one| self.line(one))
            .collect();
        sections.push(("What has to be true", covered.join("\n")));
        sections.push(("The map", self.map()?));
        Ok(sections)
    }

    /// None for a criterion that the goal does not have any more.
    fn line(&self, covered: &Covered) -> Option<String> {
        match covered {
            Covered::Criterion { id, .. } => {
                let criterion = self.goal.as_ref()?.criterion(id)?;
                Some(format!(
                    "- {}\n  How to see it: {}",
                    criterion.text, criterion.check
                ))
            }
            Covered::Promise { text, .. } => Some(format!("- {text}")),
        }
    }

    fn map(&self) -> serde_json::Result<String> {
        let differences: &[MapDifference] = match &self.planned.map_change {
            Some(Json(differences)) => differences,
            None => &[],
        };
        if differences.is_empty() {
            return Ok("The map of the product stays as it is.".to_owned());
        }
        let lines: Vec<_> = differences
            .iter()
            .map(|difference| Ok(format!("- `{}`", serde_json::to_string(difference)?)))
            .collect::<serde_json::Result<_>>()?;
        Ok(format!(
            "The map of the product has to change exactly like this:\n\n{}",
            lines.join("\n")
        ))
    }
}
