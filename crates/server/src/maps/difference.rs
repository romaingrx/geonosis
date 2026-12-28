//! Says what changed between the maps of two commits.

use std::collections::{BTreeMap, BTreeSet};

use api::maps::MapDifference;

use super::{
    Id, MAP, Map, MapError, Promise, check, holds,
    packages::{self, Kind},
    tree::Tree,
};

/// Everything that a person has to approve, in a fixed order. The later map must be true,
/// so that nobody approves something else than what the code does.
///
/// It does not say when the public interface of a part changed, because only a build
/// can tell that.
///
/// # Errors
///
/// Returns an error when the later map is not true, or when one cannot be read.
pub fn differences(before: &Tree, after: &Tree) -> Result<Vec<MapDifference>, MapError> {
    let new = Map::read(after)?;
    let problems = check::problems(&new, after)?;
    if !problems.is_empty() {
        return Err(MapError::Untrue(problems));
    }
    let old = match Map::read(before) {
        // The first map of a product adds everything.
        Err(MapError::Missing) => Map::default(),
        old => old?,
    };

    let mut found = moved(
        &boxes(&old),
        &boxes(&new),
        |part| MapDifference::PartAdded { part },
        |part| MapDifference::PartRemoved { part },
    );
    found.extend(moved(
        &links(&old),
        &links(&new),
        |(from, to)| MapDifference::LinkAdded { from, to },
        |(from, to)| MapDifference::LinkRemoved { from, to },
    ));
    found.extend(moved(
        &libraries(&old, before)?,
        &libraries(&new, after)?,
        |(part, library)| MapDifference::LibraryAdded { part, library },
        |(part, library)| MapDifference::LibraryRemoved { part, library },
    ));
    found.extend(promises(&old, &new));
    found.extend(safeguards(&old, &new, before, after));
    Ok(found.into_iter().collect())
}

fn moved<T: Clone + Ord>(
    before: &BTreeSet<T>,
    after: &BTreeSet<T>,
    added: impl Fn(T) -> MapDifference,
    removed: impl Fn(T) -> MapDifference,
) -> BTreeSet<MapDifference> {
    let new = (after - before).into_iter().map(added);
    new.chain((before - after).into_iter().map(removed))
        .collect()
}

/// What the drawing shows as a box.
fn boxes(map: &Map) -> BTreeSet<String> {
    map.parts
        .keys()
        .chain(map.systems.keys())
        .map(ToString::to_string)
        .collect()
}

fn links(map: &Map) -> BTreeSet<(String, String)> {
    map.parts
        .iter()
        .flat_map(|(id, part)| {
            let all = part.uses.iter().chain(&part.calls);
            all.map(|other| (id.to_string(), other.to_string()))
        })
        .collect()
}

/// The libraries from outside that each part needs, also for its tests and tools.
fn libraries(map: &Map, tree: &Tree) -> Result<BTreeSet<(String, String)>, MapError> {
    let packages = packages::read(tree)?;
    let ours: BTreeSet<(Kind, &str)> = packages
        .iter()
        .map(|package| (package.kind, package.name.as_str()))
        .collect();
    let mut found = BTreeSet::new();
    for package in &packages {
        let Some(part) = map.id_of(&package.folder) else {
            continue;
        };
        for need in &package.needs {
            if !ours.contains(&(package.kind, need.name.as_str())) {
                let library = match &need.source {
                    Some(source) => format!("{} from {source}", need.name),
                    None => need.name.clone(),
                };
                found.insert((part.to_string(), library));
            }
        }
    }
    Ok(found)
}

fn promises(old: &Map, new: &Map) -> Vec<MapDifference> {
    let all = |map: &Map| -> BTreeMap<String, Promise> {
        let of_part = |(id, part): (&Id, &super::Part)| {
            let id = id.clone();
            let promises = part.promises.clone().into_iter();
            promises.map(move |(name, promise)| (format!("{id}/{name}"), promise))
        };
        map.parts.iter().flat_map(of_part).collect()
    };
    let (was, is) = (all(old), all(new));
    let names: BTreeSet<_> = was.keys().chain(is.keys()).collect();
    names
        .into_iter()
        .filter(|name| was.get(*name) != is.get(*name))
        .map(|name| MapDifference::PromiseChanged {
            promise: name.clone(),
            text: is.get(name).map(|promise| promise.text.to_string()),
        })
        .collect()
}

/// A change cannot take a file off the list and change it unseen, so both lists count.
fn safeguards(old: &Map, new: &Map, before: &Tree, after: &Tree) -> Vec<MapDifference> {
    let guarded: BTreeSet<_> = old.safeguards.union(&new.safeguards).collect();
    let paths: BTreeSet<_> = before.paths().chain(after.paths()).collect();
    // What a package without a part needs is in no other difference, and all code can use it.
    let is_shared = |path: &str| packages::is_manifest(path) && new.part_of(path).is_none();
    let changed = paths
        .into_iter()
        .filter(|path| is_shared(path) || guarded.iter().any(|file| holds(file, path)))
        .filter(|path| before.get(path) != after.get(path));
    let map = (frame(old, new) != frame(new, old)).then_some(MAP);
    changed
        .chain(map)
        .map(|file| MapDifference::SafeguardChanged {
            file: file.to_owned(),
        })
        .collect()
}

/// What no other difference shows, such as the owner and the folders of a part.
fn frame(map: &Map, other: &Map) -> Map {
    let mut frame = map.clone();
    frame.parts.retain(|id, _| other.parts.contains_key(id));
    frame.systems.retain(|id, _| other.systems.contains_key(id));
    for (id, part) in &mut frame.parts {
        // A link that stays can still turn from a call into code.
        let stays = |to: &Id| {
            let was = other.parts.get(id);
            was.is_some_and(|before| before.uses.contains(to) || before.calls.contains(to))
        };
        part.uses.retain(stays);
        part.calls.retain(stays);
        part.promises.clear();
    }
    frame
}
