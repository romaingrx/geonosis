use std::{fs, os::unix::fs::symlink, path::PathBuf};

use api::checks::FilePath;
use kernel::{products::ProductName, repos::Repo, runs::Role};
use server::{
    github::GitHub,
    people::{self, Login},
    products::{Agent, Program, Settings, SettingsError},
};
use sqlx::PgPool;
use uuid::Uuid;

use crate::client::{enroll, on_github};

pub(crate) const PRODUCT: &str = r#"
owner = "Ada"
repos = ["ada/poggle", "ada/site"]
checks_repo = "ada/poggle-checks"
image = "geonosis.test/poggle"
program = { build = "make", path = "out/poggle" }

[agents]
planner = { harness = "claude-code", provider = "anthropic", model = "claude-planner" }
checker = { harness = "claude-code", provider = "anthropic", model = "claude-checker" }
builder = { harness = "claude-code", provider = "anthropic", model = "claude-builder", effort = "high" }
reviewer = { harness = "claude-code", provider = "anthropic", model = "claude-reviewer" }
"#;

/// A folder with the settings of products, as a person writes them.
pub(crate) struct Folder(pub(crate) PathBuf);

impl Folder {
    pub(crate) fn new(products: &[(&str, &str)]) -> Self {
        let root = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(Uuid::new_v4().to_string());
        fs::create_dir_all(root.join(".git")).unwrap();
        for (name, text) in products {
            fs::create_dir(root.join(name)).unwrap();
            fs::write(root.join(name).join("product.toml"), text).unwrap();
        }
        Self(root)
    }

    /// The file of the secret with which people sign in. A file is no product.
    pub(crate) fn with_secret(&self, secret: &str) -> PathBuf {
        let file = self.0.join("github.secret");
        fs::write(&file, secret).unwrap();
        file
    }

    fn read(&self) -> Result<Settings, SettingsError> {
        Settings::read(&self.0)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.0));
    }
}

#[sqlx::test]
async fn every_product_of_the_folder_is_read(pool: PgPool) {
    let login = Login::parse("ada").unwrap();
    let ada = people::enroll_account(&pool, &login, &on_github("7")).await;
    let ada = ada.unwrap();
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", PRODUCT)]);
    let products = folder.read().unwrap().with_owners(&pool, GitHub::SYSTEM);
    let products = products.await.unwrap();
    let [poggle, shop] = products.iter().collect::<Vec<_>>()[..] else {
        panic!("{products:?}");
    };
    assert_eq!(poggle.name, ProductName::parse("poggle").unwrap());
    assert_eq!(shop.name, ProductName::parse("shop").unwrap());
    assert_eq!(poggle.owner, ada);
    let repos = ["ada/poggle", "ada/site"].map(|repo| Repo::parse(repo).unwrap());
    assert_eq!(poggle.repos, repos);
    let builder = poggle.agents.of(Role::Builder);
    let expected = Agent {
        harness: "claude-code".to_owned(),
        provider: "anthropic".to_owned(),
        model: "claude-builder".to_owned(),
        effort: Some("high".to_owned()),
    };
    assert_eq!(*builder, expected);
    let program = Program {
        build: "make".to_owned(),
        path: FilePath::try_from("out/poggle".to_owned()).unwrap(),
    };
    assert_eq!(poggle.program, program);
    assert_eq!(poggle.live_address, None);
}

#[test]
fn a_mistake_is_named_with_its_file() {
    let change = |from: &str, to: &str| {
        assert!(PRODUCT.contains(from), "{from}");
        PRODUCT.replacen(from, to, 1)
    };
    for (text, mistake) in [
        (
            change("image", "picture = \"x\"\nimage"),
            "unknown field `picture`",
        ),
        (
            change("image = \"geonosis.test/poggle\"", ""),
            "missing field `image`",
        ),
        (change("geonosis.test/poggle", " "), "this text is empty"),
        (change("path = ", "folder = "), "unknown field `folder`"),
        (change("\"Ada\"", "\"\""), "a login cannot be empty"),
        (change("ada/site", "site"), "a repo is `owner/name`"),
        (
            change("[\"ada/poggle\", \"ada/site\"]", "[]"),
            "`repos` is empty",
        ),
        (
            change("ada/site", "Ada/Poggle-Checks"),
            "`Ada/Poggle-Checks` holds hidden checks",
        ),
        (
            change("claude-code", "pi"),
            "unknown variant `pi`, expected `claude-code`",
        ),
        (
            change("anthropic", "acme"),
            "unknown variant `acme`, expected `anthropic`",
        ),
    ] {
        let folder = Folder::new(&[("poggle", &text)]);
        let error = folder.read().unwrap_err().to_string();
        let file = folder.0.join("poggle/product.toml");
        assert!(error.starts_with(&file.display().to_string()), "{error}");
        assert!(error.contains(mistake), "{error}");
    }
}

#[test]
fn no_product_builds_in_the_hidden_checks_of_another() {
    let shop = PRODUCT.replace("ada/site", "ada/poggle-checks").replace(
        "checks_repo = \"ada/poggle-checks\"",
        "checks_repo = \"ada/shop-checks\"",
    );
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", &shop)]);
    let error = folder.read().unwrap_err().to_string();
    let file = folder.0.join("shop/product.toml");
    assert!(error.starts_with(&file.display().to_string()), "{error}");
}

#[test]
fn a_folder_that_holds_no_product_is_a_mistake() {
    let wrong_name = Folder::new(&[("Poggle", PRODUCT)]);
    let no_file = Folder::new(&[]);
    fs::create_dir(no_file.0.join("poggle")).unwrap();
    for (folder, mistake) in [
        (Folder::new(&[]), "it holds no product"),
        (wrong_name, "its name is not the name of a product"),
        (no_file, "cannot read it"),
    ] {
        let error = folder.read().unwrap_err().to_string();
        assert!(error.contains(mistake), "{error}");
    }
}

#[test]
fn a_product_that_cannot_be_read_is_named() {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    let shop = folder.0.join("shop");
    symlink("nowhere", &shop).unwrap();
    let error = folder.read().unwrap_err().to_string();
    let expected = format!("{}: cannot read it: ", shop.display());
    assert!(error.starts_with(&expected), "{error}");
}

#[sqlx::test]
async fn an_owner_that_core_does_not_know_is_a_mistake(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    let file = folder.0.join("poggle/product.toml");
    let assert_mistake = async |mistake: &str| {
        let found = folder.read().unwrap().with_owners(&pool, GitHub::SYSTEM);
        let error = found.await.unwrap_err().to_string();
        let expected = format!("{}: core does not know the {mistake}", file.display());
        assert!(error.starts_with(&expected), "{error}");
    };
    assert_mistake("owner `Ada`").await;
    enroll(&pool, "ada").await;
    assert_mistake("account of the owner `Ada`").await;
}
