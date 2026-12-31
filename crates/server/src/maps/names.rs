use api::maps::MapDifference;
use thiserror::Error;

use super::Id;

#[derive(Debug, Error)]
#[error("the change of the map is wrong: {0}")]
pub struct InvalidName(String);

/// Refuses a name that no map can hold.
pub(crate) fn check_names(differences: &[MapDifference]) -> Result<(), InvalidName> {
    differences
        .iter()
        .try_for_each(check_name)
        .map_err(InvalidName)
}

fn check_name(difference: &MapDifference) -> Result<(), String> {
    let id = |text: &str| Id::try_from(text.to_owned()).map(drop);
    match difference {
        MapDifference::PartAdded { part }
        | MapDifference::PartRemoved { part }
        | MapDifference::InterfaceChanged { part }
        | MapDifference::LibraryAdded { part, .. }
        | MapDifference::LibraryRemoved { part, .. } => id(part),
        MapDifference::LinkAdded { from, to } | MapDifference::LinkRemoved { from, to } => {
            id(from)?;
            id(to)
        }
        MapDifference::PromiseChanged { promise, .. } => {
            let (part, name) = promise.split_once('/').unwrap_or((promise, ""));
            id(part)?;
            id(name)
        }
        MapDifference::SafeguardChanged { .. } => Ok(()),
    }
}
