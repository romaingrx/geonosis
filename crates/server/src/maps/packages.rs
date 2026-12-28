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
        let package = manifest.get("package");
        if let Some(name) = package.and_then(|package| package.get("name")?.as_str()) {
            packages.push(Package {
                kind: Kind::Crate,
                name: name.to_owned(),
                folder: (*folder).to_owned(),
                needs: crate_needs(folder, manifest, &crates),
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
                let renamed = |need: &Toml| Some(need.get("package")?.as_str()?.to_owned());
                let inherited = || renamed(shared?.get(name)?);
                Need {
                    name: renamed(details)
                        .or_else(inherited)
                        .unwrap_or_else(|| name.clone()),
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
    for (list, is_for_development) in [
        ("dependencies", false),
        ("optionalDependencies", false),
        ("peerDependencies", false),
        ("devDependencies", true),
    ] {
        let list = manifest.get(list).and_then(Json::as_object);
        for (name, version) in list.into_iter().flatten() {
            needs.insert(Need {
                name: version.as_str().and_then(alias).unwrap_or(name).to_owned(),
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
    })
}

/// The real name in `workspace:<name>@<version>` or `npm:<name>@<version>`.
fn alias(version: &str) -> Option<&str> {
    let real = version
        .strip_prefix("workspace:")
        .or_else(|| version.strip_prefix("npm:"))?;
    let (name, _) = real.rsplit_once('@')?;
    (!name.is_empty()).then_some(name)
}
