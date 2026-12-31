use kernel::repos::{Change, Combination, Difference, Edit, InvalidRepo, Repo};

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
fn a_repo_that_does_not_change_has_no_edit() {
    let base = [repo("poggle"), repo("site"), repo("docs")]
        .map(|repo| (repo, commit(1)))
        .into();
    let change = Change {
        base: [(repo("poggle"), commit(2)), (repo("site"), commit(3))].into(),
        head: [(repo("poggle"), commit(4)), (repo("site"), commit(3))].into(),
    };
    let difference = Difference {
        base: commit(2),
        head: commit(4),
    };
    assert_eq!(
        change.differences(),
        [(repo("poggle"), difference.clone())].into()
    );
    for (combination, edit) in [
        (
            Combination::Add(change.clone()),
            Edit::Apply(difference.clone()),
        ),
        (Combination::TakeOut(change), Edit::Revert(difference)),
    ] {
        let edits = combination.edits(&base);
        assert_eq!(edits, [(repo("poggle"), edit)].into());
    }
}
