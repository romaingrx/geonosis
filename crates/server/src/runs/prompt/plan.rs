use kernel::{issues::Title, repos::Repo};

use super::{ASKING, Quoted, Section, earlier_section, goal_sections, join, named};
use crate::{
    decisions::{Earlier, MapRefusal},
    goals::Goal,
};

pub(in crate::runs) struct PlanBrief<'a> {
    pub(in crate::runs) title: Title,
    pub(in crate::runs) description: Section,
    pub(in crate::runs) goal: &'a Goal,
    pub(in crate::runs) repos: &'a [Repo],
    /// The version of the map change in the last plan.
    pub(in crate::runs) planned: Option<String>,
    pub(in crate::runs) refusals: Vec<MapRefusal>,
    pub(in crate::runs) comments: Section,
    /// From old to new.
    pub(in crate::runs) earlier: Vec<Earlier>,
}

const RULES: &str = "\
Plan the change below for the repo in this folder. Read its code and the map of the product first.

- Change nothing. Somebody else builds it, and gets the goal, your criteria and your change of the map.
";

impl PlanBrief<'_> {
    pub(in crate::runs) fn prompt(&self) -> String {
        let title = self.title.as_str().to_owned();
        let mut sections = vec![("The change", title), self.description.clone()];
        sections.extend(goal_sections(self.goal));
        sections.extend([
            ("The criteria of the goal", self.criteria()),
            self.comments.clone(),
            ("The repos of the product", self.repos()),
            ("Changes of the map that a person refused", self.refusals()),
            earlier_section(&self.earlier),
        ]);
        join(&format!("{RULES}{ASKING}"), sections)
    }

    fn criteria(&self) -> String {
        let criteria = self.goal.text.criteria.iter().map(named);
        criteria.collect::<Vec<_>>().join("\n")
    }

    fn repos(&self) -> String {
        let repos = self.repos.iter().map(|repo| format!("- {}", repo.as_str()));
        repos.collect::<Vec<_>>().join("\n")
    }

    /// A change that is not of the last plan can come from a run with the hidden checks, so it
    /// stays out.
    fn refusals(&self) -> String {
        let refusals = self.refusals.iter().map(|refusal| {
            let MapRefusal { version, reason } = refusal;
            if self.planned.as_ref() == Some(version) {
                format!("{}\n\n{}", Quoted(version), Quoted(reason))
            } else {
                Quoted(reason).to_string()
            }
        });
        refusals.collect::<Vec<_>>().join("\n\n")
    }
}
