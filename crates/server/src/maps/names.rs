use api::maps::MapDifference;
use thiserror::Error;

use super::{Id, Line};

#[derive(Debug, Error)]
#[error("the change of the map is wrong: {0}")]
pub struct InvalidName(String);

/// Refuses a name or a text that no map can hold.
pub(crate) fn check_names(differences: &[MapDifference]) -> Result<(), InvalidName> {
    differences
        .iter()
        .try_for_each(check_name)
        .map_err(InvalidName)
}

fn check_name(difference: &MapDifference) -> Result<(), String> {
    let id = |text: &str| Id::try_from(text.to_owned()).map(drop);
    let line = |field: &str, text: &str| {
        Line::try_from(text.to_owned())
            .map(drop)
            .map_err(|error| format!("`{field}`: {error}"))
    };
    match difference {
        MapDifference::PartAdded { part }
        | MapDifference::PartRemoved { part }
        | MapDifference::InterfaceChanged { part } => id(part),
        MapDifference::LibraryAdded { part, library }
        | MapDifference::LibraryRemoved { part, library } => {
            id(part)?;
            line("library", library)
        }
        MapDifference::LinkAdded { from, to } | MapDifference::LinkRemoved { from, to } => {
            id(from)?;
            id(to)
        }
        MapDifference::PromiseChanged { promise, text } => {
            let (part, name) = promise.split_once('/').unwrap_or((promise, ""));
            id(part)?;
            id(name)?;
            text.as_ref().map_or(Ok(()), |text| line("text", text))
        }
        MapDifference::SafeguardChanged { file } => line("file", file),
    }
}
