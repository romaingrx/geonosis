//! The questions that wait for a person, in all issues.

use std::collections::BTreeMap;

use api::decisions::OpenDecisions;

use super::{Issues, change::Loaded, service::IssueError, store};

impl Issues {
    /// From old to new. Several issues of a goal ask the same question about it, so the
    /// oldest of them shows it.
    pub(super) async fn open_decisions(&self) -> Result<OpenDecisions, IssueError> {
        let reader = self.0.reader()?;
        let mut db = self.0.snapshot().await?;
        // The ids sort by time.
        let mut items = BTreeMap::new();
        for issue in store::asking(&mut *db, reader).await? {
            let loaded = Loaded::read(&mut db, issue).await?;
            for decision in loaded.open_decisions(&mut db, reader).await? {
                items.entry(decision.id).or_insert(decision);
            }
        }
        Ok(OpenDecisions {
            items: items.into_values().collect(),
        })
    }
}
