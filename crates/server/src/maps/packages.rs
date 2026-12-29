//! Reads which crates and npm packages a repo has, and what each one needs.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value as Json;
use toml::{Table, Value as Toml};

use super::{
    MapError, holds, parse_toml,
    tree::{Tree, decode},
};

pub(super) const CRATE: &str = "Cargo.toml";
const NPM: &str = "package.json";

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) struct Package {
    pub(super) kind: Kind,
    pub(super) name: String,
    /// Empty for the root of the repo.
    pub(super) folder: String,
    pub(super) needs: BTreeSet<Need>,
    /// Names that hide which package they are, because they stand for a path.
    pub(super) by_path: BTreeSet<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Kind {
    Crate,
    Npm,
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) struct Need {
    /// The real name, also when the code uses another one.
    pub(super) name: String,
    /// Where it comes from, when that is not the usual registry.
    pub(super) source: Option<String>,
    /// Only tools and tests use it, and the product does not.
    pub(super) is_for_development: bool,
}

pub(super) fn read(tree: &Tree) -> Result<Vec<Package>, MapError> {
    let mut crates: BTreeMap<&str, Table> = BTreeMap::new();
    let mut packages = Vec::new();
    for (path, content) in tree.files() {
        let (folder, file) = path.rsplit_once('/').unwrap_or(("", path));
        if file == CRATE {
            crates.insert(folder, parse_toml(path, &decode(path, content)?)?);
        } else if file == NPM {
            packages.push(npm(path, content, folder)?);
        }
    }
    for (folder, manifest) in &crates {
        // Cargo still reads the old name of this table.
        let package = manifest.get("package").or_else(|| manifest.get("project"));
        if let Some(name) = package.and_then(|package| package.get("name")?.as_str()) {
            packages.push(Package {
                kind: Kind::Crate,
                name: name.to_owned(),
                folder: (*folder).to_owned(),
                needs: crate_needs(folder, manifest, &crates),
                // `names` finds a crate by its real name, also behind a path.
                by_path: BTreeSet::new(),
            });
        }
    }
    Ok(packages)
}

/// Whether this file says which packages there are.
pub(super) fn is_manifest(path: &str) -> bool {
    matches!(path.rsplit('/').next(), Some(CRATE | NPM))
}

fn crate_needs(folder: &str, manifest: &Table, crates: &BTreeMap<&str, Table>) -> BTreeSet<Need> {
    // The closest workspace above the crate, which it inherits from.
    let shared = crates
        .iter()
        .filter(|(above, _)| above.is_empty() || holds(above, folder))
        .filter_map(|(above, found)| Some((above.len(), found.get("workspace")?)))
        .max_by_key(|(depth, _)| *depth)
        .and_then(|(_, workspace)| workspace.get("dependencies"));
    let platforms = manifest
        .get("target")
        .and_then(Toml::as_table)
        .into_iter()
        .flat_map(Table::values)
        .filter_map(Toml::as_table);
    let mut needs = BTreeSet::new();
    for table in platforms.chain([manifest]) {
        for (list, is_for_development) in [
            ("dependencies", false),
            ("build-dependencies", false),
            ("build_dependencies", false),
            ("dev-dependencies", true),
            ("dev_dependencies", true),
        ] {
            let list = table.get(list).and_then(Toml::as_table);
            needs.extend(list.into_iter().flatten().map(|(name, details)| {
                let said = |field: &str| {
                    let inherited = || shared?.get(name)?.get(field);
                    let value = details.get(field).or_else(inherited)?;
                    Some(value.as_str()?.to_owned())
                };
                Need {
                    name: said("package").unwrap_or_else(|| name.clone()),
                    source: ["git", "registry", "registry-index"]
                        .into_iter()
                        .find_map(said),
                    is_for_development,
                }
            }));
        }
    }
    needs
}

fn npm(path: &str, content: &[u8], folder: &str) -> Result<Package, MapError> {
    let manifest: Json = serde_json::from_slice(content).map_err(|source| MapError::Json {
        path: path.to_owned(),
        source,
    })?;
    let mut needs = BTreeSet::new();
    let mut by_path = BTreeSet::new();
    for (list, is_for_development) in [
        ("dependencies", false),
        ("optionalDependencies", false),
        ("peerDependencies", false),
        ("devDependencies", true),
    ] {
        let list = manifest.get(list).and_then(Json::as_object);
        for (name, wanted) in list.into_iter().flatten() {
            let version = wanted.as_str().unwrap_or_default();
            if is_path(version) {
                by_path.insert(name.clone());
            }
            needs.insert(Need {
                name: alias(version).unwrap_or(name).to_owned(),
                source: is_elsewhere(version).then(|| version.to_owned()),
                is_for_development,
            });
        }
    }
    Ok(Package {
        kind: Kind::Npm,
        // A package without a name cannot be needed by another one.
        name: manifest
            .get("name")
            .and_then(Json::as_str)
            .unwrap_or(folder)
            .to_owned(),
        folder: folder.to_owned(),
        needs,
        by_path,
    })
}

/// The real name in `workspace:<name>@<version>`, `npm:<name>@<version>` or `npm:<name>`.
fn alias(version: &str) -> Option<&str> {
    let (real, can_be_a_name) = match version.strip_prefix("npm:") {
        Some(real) => (real, true),
        None => (version.strip_prefix("workspace:")?, false),
    };
    match real.rsplit_once('@') {
        Some((name, _)) if !name.is_empty() => Some(name),
        // The only `@` starts the name, as in `@scope/name`.
        Some(_) => Some(real),
        None => can_be_a_name.then_some(real),
    }
}

/// Whether it is the address of a git repo or of an archive, and not a version.
fn is_elsewhere(version: &str) -> bool {
    let is_known = ["workspace:", "npm:", "catalog:"]
        .iter()
        .any(|start| version.starts_with(start));
    !is_known && version.contains([':', '/'])
}

fn is_path(version: &str) -> bool {
    let place = version.strip_prefix("workspace:").unwrap_or(version);
    ["link:", "file:", ".", "/", "~/"]
        .iter()
        .any(|start| place.starts_with(start))
}
