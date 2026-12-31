use kernel::repos::{Change, Combination, Commits, Difference, Edit, InvalidRepo, Repo};

use crate::factory::{commit, repo};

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

#[test]
fn checks_go_to_the_first_repo_of_the_product_that_the_issue_touches() {
    let product = [repo("poggle"), repo("site"), repo("docs")];
    let base = Commits::from([(repo("docs"), commit(1)), (repo("site"), commit(2))]);
    let checks = Combination::Publish(commit(3));
    let copy = Edit::CopyFiles {
        source: repo("poggle-checks"),
        commit: commit(3),
        folder: "checks",
    };
    let edits = checks.edits(&product, &repo("poggle-checks"), &base);
    assert_eq!(edits, [(repo("site"), copy)].into());
}

#[test]
fn a_repo_that_does_not_change_has_no_edit() {
    let product = [repo("poggle"), repo("site"), repo("docs")];
    let base = product.clone().map(|repo| (repo, commit(1))).into();
    let change = Change {
        base: [(repo("poggle"), commit(2)), (repo("site"), commit(3))].into(),
        head: [(repo("poggle"), commit(4)), (repo("site"), commit(3))].into(),
    };
    let difference = Difference {
        base: commit(2),
        head: commit(4),
    };
    for (combination, edit) in [
        (
            Combination::Add(change.clone()),
            Edit::Apply(difference.clone()),
        ),
        (Combination::TakeOut(change), Edit::Revert(difference)),
    ] {
        let edits = combination.edits(&product, &repo("poggle-checks"), &base);
        assert_eq!(edits, [(repo("poggle"), edit)].into());
    }
}
