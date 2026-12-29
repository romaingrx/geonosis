use kernel::repos::{InvalidRepo, Repo};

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
