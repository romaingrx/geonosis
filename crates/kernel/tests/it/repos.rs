use std::collections::BTreeSet;

use kernel::repos::{Change, Commits, InvalidRepo, Part, Repo};

use crate::factory::{commit, part, repo};

#[test]
fn a_repo_is_an_owner_and_a_name() {
    for name in ["ada/poggle", "ada/.github", "A-1/my_shop.rs"] {
        assert_eq!(Repo::parse(name).unwrap().as_str(), name);
    }
    for wrong in [
        "",
        "poggle",
        "/poggle",
        "ada/",
        "a/b/c",
        "ada/..",
        "../poggle",
        "a b/c",
        "ada/é",
    ] {
        assert_eq!(Repo::parse(wrong), Err(InvalidRepo), "{wrong}");
    }
}

/// Every list of up to five parts in three repos.
fn changes() -> Vec<Change> {
    let names = ["api", "web", "docs"];
    let base: Commits = names.map(repo).into_iter().zip((1..).map(commit)).collect();
    let mut longest = vec![Vec::new()];
    let mut lists = longest.clone();
    for number in 11..16 {
        longest = longest
            .iter()
            .flat_map(|parts: &Vec<Part>| {
                names.map(|name| {
                    let next = part(repo(name), commit(number));
                    parts.iter().cloned().chain([next]).collect()
                })
            })
            .collect();
        lists.extend(longest.clone());
    }
    let change = |parts| Change {
        base: base.clone(),
        parts,
    };
    lists.into_iter().map(change).collect()
}

#[test]
fn the_parts_lead_from_the_base_to_the_head_in_any_order_and_number() {
    let changes = changes();
    assert_eq!(changes.len(), 364);
    for change in &changes {
        let mut main = change.base.clone();
        for (landed, part) in change.differences().into_iter().enumerate() {
            assert_eq!(main, change.after(landed));
            assert_eq!(main.insert(part.repo, part.head), Some(part.base));
        }
        assert_eq!(main, change.head());
        assert_eq!(change.is_whole(), !change.parts.is_empty());
    }
}

#[test]
fn a_yes_covers_exactly_these_parts_in_this_order() {
    let versions: BTreeSet<_> = changes().iter().map(Change::version).collect();
    assert_eq!(versions.len(), 364);
}
