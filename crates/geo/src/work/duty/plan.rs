use api::{changes::Covered, maps::MapDifference, repos::RepoName, runs::RunResult};
use serde::Deserialize;
use utoipa::ToSchema;

/// The plan of one change.
// The agent reads these comments in the schema.
#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct Plan {
    /// What you planned and what you decided, in a few sentences.
    summary: String,
    /// The criteria of the goal that this change makes true.
    #[schema(inline, min_items = 1)]
    criteria: Vec<Criterion>,
    /// The repos to change, in the order in which they land.
    #[schema(inline, min_items = 1)]
    repos: Vec<RepoName>,
    /// How the map of the product changes. Empty when it stays the same.
    #[schema(inline)]
    map_change: Vec<MapDifference>,
}

#[derive(Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
struct Criterion {
    id: String,
    revision: u32,
}

impl Plan {
    pub(super) fn finish(self) -> (RunResult, String) {
        let covers = self
            .criteria
            .into_iter()
            .map(|Criterion { id, revision }| Covered::Criterion { id, revision });
        let planned = RunResult::Planned {
            covers: covers.collect(),
            repos: self.repos,
            map_change: self.map_change,
            // The planner does not see the other issues.
            blocked_by: Vec::new(),
        };
        (planned, self.summary)
    }
}
