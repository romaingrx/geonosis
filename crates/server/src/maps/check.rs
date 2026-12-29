//! Compares the map with the code.

use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use super::{
    Id, MAP, Map, MapError, holds,
    packages::{self, Kind, Package},
    tree::Tree,
};

/// Says each place where the map and the code differ. `tests` are the names of the tests
/// that run, as the promises write them.
///
/// # Errors
///
/// Returns an error when the map is not true, or when a file cannot be read.
pub fn check(tree: &Tree, tests: &BTreeSet<String>) -> Result<Map, MapError> {
    let map = Map::read(tree)?;
    let mut problems = problems(&map, tree)?;
    problems.extend(promises(&map, tests));
    judged(map, problems)
}

/// The map, when the files agree with it. It does not look for the tests of the promises,
/// because only a build knows them.
///
/// # Errors
///
/// Returns an error when the map is not true, or when a file cannot be read.
pub fn true_map(tree: &Tree) -> Result<Map, MapError> {
    let map = Map::read(tree)?;
    let problems = problems(&map, tree)?;
    judged(map, problems)
}

fn judged(map: Map, problems: Vec<String>) -> Result<Map, MapError> {
    if problems.is_empty() {
        Ok(map)
    } else {
        Err(MapError::Untrue(problems))
    }
}

/// Every problem that the files show, without running anything.
fn problems(map: &Map, tree: &Tree) -> Result<Vec<String>, MapError> {
    let packages = packages::read(tree)?;
    let mut problems = folders(map, tree);
    problems.extend(files(map, tree));
    problems.extend(names(map, &packages));
    problems.extend(links(map, &packages));
    problems.extend(calls(map));
    problems.extend(paths(map, tree));
    Ok(problems)
}

/// The packages of ours that a package needs, with the part of each one.
pub(super) fn needs_of_ours<'a>(
    map: &'a Map,
    packages: &'a [Package],
    package: &'a Package,
) -> impl Iterator<Item = (&'a Package, Option<&'a Id>, bool)> {
    package.needs.iter().flat_map(move |need| {
        // By name alone, because a patch can send any dependency to one of our packages.
        packages
            .iter()
            .filter(|other| other.kind == package.kind && other.name == need.name)
            .map(|other| (other, map.id_of(&other.folder), need.is_for_development))
    })
}

fn folders(map: &Map, tree: &Tree) -> Vec<String> {
    let mut problems = Vec::new();
    let mut all = Vec::new();
    for (id, part) in &map.parts {
        if part.folders.is_empty() {
            problems.push(format!("part `{id}` has no folder"));
        }
        all.extend(
            part.folders
                .iter()
                .map(|folder| (format!("part `{id}`"), folder)),
        );
    }
    all.extend(
        map.unmapped
            .iter()
            .map(|folder| ("`unmapped`".to_owned(), folder)),
    );
    for (index, (owner, folder)) in all.iter().enumerate() {
        if !tree.paths().any(|path| holds(folder, path)) {
            problems.push(format!("{owner} names `{folder}`, which holds no file"));
        }
        for (other_owner, other) in all.iter().skip(index.saturating_add(1)) {
            if holds(folder, other) || holds(other, folder) {
                problems.push(format!(
                    "`{folder}` of {owner} and `{other}` of {other_owner} overlap"
                ));
            }
        }
    }
    for file in &map.safeguards {
        if !tree.paths().any(|path| holds(file, path)) {
            problems.push(format!("`safeguards` names `{file}`, which does not exist"));
        }
    }
    problems
}

/// Each file is in a part, in an unmapped folder or directly in the root. Rust code is
/// always in a part.
fn files(map: &Map, tree: &Tree) -> Vec<String> {
    let is_unmapped =
        |path: &str| !path.contains('/') || map.unmapped.iter().any(|folder| holds(folder, path));
    let homeless = tree
        .paths()
        .filter(|path| map.part_of(path).is_none())
        .filter(|path| has_ending(path, "rs") || !is_unmapped(path))
        .map(|path| format!("`{path}` belongs to no part"));
    // pnpm reads these too, but the check does not.
    let unread = tree
        .paths()
        .filter(|path| {
            matches!(
                path.rsplit('/').next(),
                Some("package.yaml" | "package.json5")
            )
        })
        .map(|path| format!("`{path}` hides what it needs: use `package.json`"));
    homeless.chain(unread).collect()
}

fn has_ending(path: &str, ending: &str) -> bool {
    Path::new(path)
        .extension()
        .is_some_and(|found| found == ending)
}

/// A link is found by the name of a package, so two packages cannot share one.
fn names(map: &Map, packages: &[Package]) -> Vec<String> {
    let mut problems = Vec::new();
    let mut seen = BTreeSet::new();
    for package in packages {
        let Package {
            kind, name, folder, ..
        } = package;
        if !seen.insert((kind, name)) {
            problems.push(format!("two packages have the name `{name}`"));
        }
        problems.extend(package.by_path.iter().map(|need| {
            format!("`{name}` needs `{need}` by its path, which hides the package behind it")
        }));
        if *kind == Kind::Crate && map.part_of(folder).is_none() {
            problems.push(format!("crate `{name}` belongs to no part"));
        }
        for (id, part) in &map.parts {
            for inner in &part.folders {
                if inner != folder && !folder.is_empty() && holds(folder, inner) {
                    problems.push(format!(
                        "part `{id}` starts inside `{name}`, where links are not checked"
                    ));
                }
            }
        }
    }
    problems
}

fn links(map: &Map, packages: &[Package]) -> Vec<String> {
    let mut problems = Vec::new();
    let mut real: BTreeMap<&Id, BTreeSet<&Id>> = BTreeMap::new();
    for package in packages {
        let name = &package.name;
        let part = map.id_of(&package.folder);
        for (other, owner, is_for_development) in needs_of_ours(map, packages, package) {
            match (part, owner) {
                (Some(part), Some(owner)) if part != owner => {
                    real.entry(part).or_default().insert(owner);
                }
                (Some(_), None) if !is_for_development => problems.push(format!(
                    "`{name}` needs `{}`, which belongs to no part, for more than development",
                    other.name
                )),
                // Every package can find what the root needs, so this would hide a link.
                (None, Some(owner)) => problems.push(format!(
                    "`{name}` belongs to no part, but it needs `{}` of part `{owner}`",
                    other.name
                )),
                (Some(_), Some(_) | None) | (None, None) => {}
            }
        }
    }
    let nothing = BTreeSet::new();
    for (id, part) in &map.parts {
        let real = real.get(id).unwrap_or(&nothing);
        for other in real {
            if !part.uses.contains(other) {
                problems.push(format!(
                    "the code links `{id}` to `{other}`, which `uses` does not allow"
                ));
            }
        }
        for other in &part.uses {
            if !map.parts.contains_key(other) {
                problems.push(format!(
                    "`uses` of `{id}` names `{other}`, which is not a part"
                ));
            } else if !real.contains(other) {
                problems.push(format!(
                    "`uses` of `{id}` names `{other}`, but the code has no such link"
                ));
            }
        }
    }
    problems
}

fn calls(map: &Map) -> Vec<String> {
    let mut problems = Vec::new();
    for id in map.systems.keys() {
        if map.parts.contains_key(id) {
            problems.push(format!("`{id}` is both a part and a system"));
        }
    }
    for (id, part) in &map.parts {
        for other in &part.calls {
            if part.uses.contains(other) {
                problems.push(format!("`{other}` is in both `uses` and `calls` of `{id}`"));
            }
            if other == id || !(map.parts.contains_key(other) || map.systems.contains_key(other)) {
                problems.push(format!(
                    "`calls` of `{id}` names `{other}`, which is not another part or a system"
                ));
            }
        }
    }
    problems
}

/// A path such as `../../other/src/file` can bring in the code of another part without
/// a dependency, in every language.
fn paths(map: &Map, tree: &Tree) -> Vec<String> {
    let mut problems = Vec::new();
    for (path, content) in tree.files() {
        let Some((id, part)) = map.part_of(path) else {
            continue;
        };
        // Text for people can link to anything.
        if has_ending(path, "md") {
            continue;
        }
        let text = String::from_utf8_lossy(content);
        let is_in_path = |c: char| c.is_alphanumeric() || "./_-@".contains(c);
        let found: BTreeSet<_> = text
            .split(|c| !is_in_path(c))
            .filter(|word| word.contains("../"))
            .filter_map(|word| target(tree, path, word))
            .filter_map(|target| Some((map.part_of(target)?.0, target)))
            .filter(|(other, _)| {
                *other != id && !part.uses.contains(other) && !part.calls.contains(other)
            })
            .collect();
        problems.extend(found.iter().map(|(other, target)| {
            format!("`{path}` reads `{target}`, but the map does not link `{id}` to `{other}`")
        }));
    }
    problems
}

/// The file that a relative path leads to. Code can leave out the ending of a file.
fn target<'a>(tree: &'a Tree, from: &str, word: &str) -> Option<&'a str> {
    let folder = |path: &str| {
        path.rsplit_once('/')
            .map_or("", |(folder, _)| folder)
            .to_owned()
    };
    // `concat!(env!("CARGO_MANIFEST_DIR"), "/../other")` starts at the package, and so does
    // the path of a macro such as `migrate!` or of a file that a test opens.
    let from_package = || {
        let package = tree
            .paths()
            .filter(|path| packages::is_manifest(path))
            .map(folder)
            .filter(|package| holds(package, from))
            .max_by_key(String::len)?;
        find(tree, from, &package, word)
    };
    if word.starts_with('/') {
        from_package()
    } else {
        find(tree, from, &folder(from), word).or_else(from_package)
    }
}

fn find<'a>(tree: &'a Tree, from: &str, base: &str, word: &str) -> Option<&'a str> {
    let mut steps: Vec<&str> = base.split('/').filter(|step| !step.is_empty()).collect();
    for step in word.split('/') {
        match step {
            "" | "." => {}
            ".." => {
                steps.pop()?;
            }
            name => steps.push(name),
        }
    }
    let wanted = steps.join("/");
    // It names the folder of each crate that it needs, which `links` checks.
    let is_exact = from.rsplit('/').next() == Some(packages::CRATE);
    tree.paths().find(|path| {
        path.strip_prefix(&wanted).is_some_and(|rest| {
            rest.is_empty() || (!is_exact && (rest.starts_with('.') || rest.starts_with('/')))
        })
    })
}

fn promises(map: &Map, tests: &BTreeSet<String>) -> Vec<String> {
    let mut problems = Vec::new();
    for (id, part) in &map.parts {
        for (name, promise) in &part.promises {
            if let Some(check) = &promise.check
                && !tests.contains(&check.0)
            {
                problems.push(format!(
                    "promise `{id}/{name}` of {MAP} names the test `{check}`, which does not run"
                ));
            }
        }
    }
    problems
}
