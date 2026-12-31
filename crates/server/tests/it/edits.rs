use kernel::{
    commits::CommitHash,
    ids::PersonId,
    products::ProductName,
    repos::{Change, Combination, Commits, Repo},
};
use server::{
    products::Product,
    reconciler::{Difference, Edit, edits},
};

fn repo(name: &str) -> Repo {
    Repo::parse(name).unwrap()
}

fn commit(digit: &str) -> CommitHash {
    CommitHash::parse(&digit.repeat(40)).unwrap()
}

fn product() -> Product {
    Product {
        name: ProductName::parse("poggle").unwrap(),
        owner: PersonId::new(1),
        repos: vec![repo("ada/poggle"), repo("ada/site"), repo("ada/docs")],
        checks_repo: repo("ada/poggle-checks"),
        live_address: None,
        image: "poggle".to_owned(),
    }
}

#[test]
fn checks_go_to_the_first_repo_of_the_product_that_the_issue_touches() {
    let base = Commits::from([
        (repo("ada/docs"), commit("1")),
        (repo("ada/site"), commit("2")),
    ]);
    let found = edits(&product(), &Combination::Publish(commit("3")), &base);
    let copy = Edit::CopyFiles {
        source: repo("ada/poggle-checks"),
        commit: commit("3"),
        folder: "checks",
    };
    assert_eq!(found, [(repo("ada/site"), copy)].into());
}

#[test]
fn a_repo_that_does_not_change_has_no_edit() {
    let base = Commits::from([
        (repo("ada/poggle"), commit("1")),
        (repo("ada/site"), commit("2")),
        (repo("ada/docs"), commit("3")),
    ]);
    let change = Change {
        base: Commits::from([
            (repo("ada/poggle"), commit("4")),
            (repo("ada/site"), commit("5")),
        ]),
        head: Commits::from([
            (repo("ada/poggle"), commit("6")),
            (repo("ada/site"), commit("5")),
        ]),
    };
    let difference = Difference {
        base: commit("4"),
        head: commit("6"),
    };
    let apply = Edit::Apply(difference.clone());
    let revert = Edit::Revert(difference);
    let added = edits(&product(), &Combination::Add(change.clone()), &base);
    assert_eq!(added, [(repo("ada/poggle"), apply)].into());
    let taken_out = edits(&product(), &Combination::TakeOut(change), &base);
    assert_eq!(taken_out, [(repo("ada/poggle"), revert)].into());
}
