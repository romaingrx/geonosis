use std::{
    fs::{self, create_dir_all},
    os::unix::fs::symlink,
    path::{Path, PathBuf},
};

use kernel::{products::ProductName, repos::Repo, runs::Role};
use server::{
    github::GitHub,
    people::{self, Login},
    products::{Factory, Products, SettingsError},
    setups::{Agent, Setup},
};
use sqlx::{PgPool, types::Json};
use uuid::Uuid;

use crate::{
    client::{enroll, on_github},
    work::hidden_checks,
};

pub(crate) const PRODUCT: &str = r#"
workflow = "standard"
owner = "Ada"
repos = ["ada/poggle", "ada/site"]
checks_repo = "ada/poggle-checks"
image = "geonosis.test/poggle"
program = { build = "make", path = "out/poggle" }
"#;

pub(crate) const WORKFLOW: &str = r#"
[agents]
planner = "planner"
checker = "checker"
builder = "builder"
reviewer = "reviewer"
"#;

/// A folder that says how products are set up, as a person writes it.
pub(crate) struct Folder(pub(crate) PathBuf);

impl Folder {
    pub(crate) fn new(products: &[(&str, &str)]) -> Self {
        let root = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(Uuid::new_v4().to_string());
        create_dir_all(root.join("products/.git")).unwrap();
        let folder = Self(root);
        folder.write("workflows/standard.toml", WORKFLOW);
        for role in ["planner", "checker", "builder", "reviewer"] {
            folder.write(&format!("agents/{role}.toml"), &agent(role, role));
        }
        for (name, text) in products {
            folder.write(&format!("products/{name}/product.toml"), text);
        }
        folder
    }

    pub(crate) fn write(&self, file: &str, text: &str) {
        let path = self.0.join(file);
        create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    /// The file of the secret with which people sign in.
    pub(crate) fn with_secret(&self, secret: &str) -> PathBuf {
        let file = self.0.join("github.secret");
        fs::write(&file, secret).unwrap();
        file
    }

    /// Starts core with these files, and returns what it said about them.
    pub(crate) async fn start(
        &self,
        pool: &PgPool,
    ) -> Result<(Products, Vec<String>), SettingsError> {
        let ada = Login::parse("ada").unwrap();
        let chosen = Factory::read(&self.0)?
            .choose(pool, &ada, GitHub::SYSTEM)
            .await?;
        let ignored = chosen.ignored().iter().map(ToString::to_string).collect();
        let person = people::enroll_account(pool, &ada, &on_github("7"))
            .await
            .unwrap();
        Ok((chosen.save(pool, person).await?, ignored))
    }

    pub(crate) async fn error(&self, pool: &PgPool) -> String {
        self.start(pool).await.unwrap_err().to_string()
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.0));
    }
}

fn agent(role: &str, model: &str) -> String {
    format!(
        "role = \"{role}\"\nharness = \"claude-code\"\nprovider = \"anthropic\"\n\
        model = \"claude-{model}\"\neffort = \"high\"\n"
    )
}

pub(crate) fn changed(text: &str, from: &str, to: &str) -> String {
    assert!(text.contains(from), "{from}");
    text.replacen(from, to, 1)
}

pub(crate) fn assert_names(error: &str, file: &Path, mistake: &str) {
    assert!(error.starts_with(&file.display().to_string()), "{error}");
    assert!(error.contains(mistake), "{error}");
}

/// Every version of the product, from old to new.
pub(crate) async fn versions(pool: &PgPool, product: &str) -> Vec<Setup> {
    let rows: Vec<Json<Setup>> =
        sqlx::query_scalar("select content from setup_version where product = $1 order by number")
            .bind(product)
            .fetch_all(pool)
            .await
            .unwrap();
    rows.into_iter().map(|row| row.0).collect()
}

async fn newest(pool: &PgPool, product: &str) -> Setup {
    versions(pool, product).await.pop().unwrap()
}

#[sqlx::test]
async fn every_product_of_the_folder_is_read(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", PRODUCT)]);
    let (products, ignored) = folder.start(&pool).await.unwrap();
    assert_eq!(ignored, [""; 0]);
    let [poggle, shop] = products.iter().collect::<Vec<_>>()[..] else {
        panic!("{products:?}");
    };
    assert_eq!(poggle.name, ProductName::parse("poggle").unwrap());
    assert_eq!(shop.name, ProductName::parse("shop").unwrap());
    assert_eq!(poggle.owner, enroll(&pool, "ada").await);
    let repos = ["ada/poggle", "ada/site"].map(|repo| Repo::parse(repo).unwrap());
    assert_eq!(poggle.repos, repos);
    assert_eq!(poggle.hidden_checks, Some(hidden_checks()));
    assert_eq!(poggle.live_address, None);
}

#[sqlx::test]
async fn products_share_a_workflow_and_replace_its_agents(pool: PgPool) {
    let replaces = format!("{PRODUCT}\n[agents]\nbuilder = \"fast\"\n");
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", &replaces)]);
    folder.write("agents/fast.toml", &agent("builder", "fast"));
    folder.start(&pool).await.unwrap();

    let poggle = newest(&pool, "poggle").await;
    let shop = newest(&pool, "shop").await;
    let builder = poggle.agents.of(Role::Builder).unwrap();
    assert_eq!(builder.name, "builder");
    let expected = Agent {
        harness: "claude-code".to_owned(),
        provider: "anthropic".to_owned(),
        model: "claude-builder".to_owned(),
        effort: Some("high".to_owned()),
    };
    assert_eq!(builder.agent, expected);
    let fast = shop.agents.of(Role::Builder).unwrap();
    assert_eq!(fast.name, "fast");
    assert_eq!(fast.agent.model, "claude-fast");
    for role in [Role::Planner, Role::Checker, Role::Reviewer] {
        assert_eq!(poggle.agents.of(role), shop.agents.of(role));
    }
}

#[sqlx::test]
async fn only_a_change_makes_a_version(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", PRODUCT)]);
    for _ in 0..2_u8 {
        folder.start(&pool).await.unwrap();
        assert_eq!(versions(&pool, "poggle").await.len(), 1);
    }
    folder.write("agents/builder.toml", &agent("builder", "newer"));
    folder.start(&pool).await.unwrap();
    folder.start(&pool).await.unwrap();
    for product in ["poggle", "shop"] {
        let [first, second] = &*versions(&pool, product).await else {
            panic!("one change is one version");
        };
        assert_eq!(first.agents.builder.agent.model, "claude-builder");
        assert_eq!(second.agents.builder.agent.model, "claude-newer");
    }
    let saved: i64 = sqlx::query_scalar("select count(*) from event where type = 'setup.saved'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(saved, 4);
}

#[sqlx::test]
async fn a_mistake_is_named_with_its_file(pool: PgPool) {
    let product = "products/poggle/product.toml";
    let workflow = "workflows/standard.toml";
    let builder = "agents/builder.toml";
    for (file, from, to, mistake) in [
        (
            product,
            "image",
            "picture = 1\nimage",
            "unknown field `picture`",
        ),
        (
            product,
            "image = \"geonosis.test/poggle\"",
            "",
            "missing field `image`",
        ),
        (product, "geonosis.test/poggle", " ", "this text is empty"),
        (product, "path = ", "folder = ", "unknown field `folder`"),
        (product, "\"Ada\"", "\"\"", "a login cannot be empty"),
        (product, "ada/site", "site", "a repo is `owner/name`"),
        (
            product,
            "[\"ada/poggle\", \"ada/site\"]",
            "[]",
            "`repos` is empty",
        ),
        (
            product,
            "ada/site",
            "Ada/Poggle-Checks",
            "`Ada/Poggle-Checks` holds hidden checks",
        ),
        (
            product,
            "\"standard\"",
            "\"quick\"",
            "there is no workflow `quick`",
        ),
        (
            product,
            "workflow = \"standard\"",
            "workflow = \"standard\"\nagents = { builder = \"fast\" }",
            "there is no agent `fast`",
        ),
        (
            product,
            "workflow = \"standard\"",
            "workflow = \"standard\"\nagents = { tester = \"fast\" }",
            "unknown field `tester`",
        ),
        (
            workflow,
            "\"reviewer\"",
            "\"builder\"",
            "the agent `builder` is a builder, so it cannot be the reviewer",
        ),
        (
            workflow,
            "\"reviewer\"",
            "\"nobody\"",
            "there is no agent `nobody`",
        ),
        (workflow, "[agents]", "[agent]", "unknown field `agent`"),
        (builder, "effort", "speed", "unknown field `speed`"),
        (
            builder,
            "claude-code",
            "pi",
            "unknown variant `pi`, expected `claude-code`",
        ),
        (
            builder,
            "anthropic",
            "acme",
            "unknown variant `acme`, expected `anthropic`",
        ),
    ] {
        let folder = Folder::new(&[("poggle", PRODUCT)]);
        let path = folder.0.join(file);
        let text = fs::read_to_string(&path).unwrap();
        folder.write(file, &changed(&text, from, to));
        assert_names(&folder.error(&pool).await, &path, mistake);
    }
    assert_eq!(versions(&pool, "poggle").await.len(), 0);
}

#[sqlx::test]
async fn a_product_with_a_mistake_goes_on_with_its_last_version(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", PRODUCT)]);
    folder.start(&pool).await.unwrap();
    let product = "products/poggle/product.toml";
    let path = folder.0.join(product);
    for (to, mistake) in [
        (changed(PRODUCT, "image", "picture"), "unknown field"),
        (changed(PRODUCT, "Ada", "bob"), "does not know the owner"),
        (
            changed(PRODUCT, "ada/site", "ada/poggle-checks"),
            "holds hidden checks",
        ),
    ] {
        folder.write(product, &to);
        let changed = changed(PRODUCT, "geonosis.test/poggle", mistake);
        folder.write("products/shop/product.toml", &changed);
        let (products, ignored) = folder.start(&pool).await.unwrap();
        let [ignored] = &*ignored else {
            panic!("{ignored:?}");
        };
        let expected = format!(
            "core goes on with the version 1 of `poggle`, because of {}",
            path.display()
        );
        assert!(ignored.starts_with(&expected), "{ignored}");
        assert!(ignored.contains(mistake), "{ignored}");
        let images: Vec<_> = products.iter().map(|one| one.image.as_str()).collect();
        assert_eq!(images, ["geonosis.test/poggle", mistake]);
        assert_eq!(versions(&pool, "poggle").await.len(), 1);
    }
    assert_eq!(versions(&pool, "shop").await.len(), 4);
}

#[sqlx::test]
async fn core_connects_the_repos_of_the_version_that_it_uses(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    folder.start(&pool).await.unwrap();
    let moved = changed(PRODUCT, "ada/site", "ada/moved");
    folder.write(
        "products/poggle/product.toml",
        &changed(&moved, "Ada", "bob"),
    );
    let ada = Login::parse("ada").unwrap();
    let factory = Factory::read(&folder.0).unwrap();
    let chosen = factory.choose(&pool, &ada, GitHub::SYSTEM).await.unwrap();
    let repos: Vec<_> = chosen.repos().map(Repo::as_str).collect();
    assert_eq!(repos, ["ada/poggle", "ada/site", "ada/poggle-checks"]);
}

#[sqlx::test]
async fn a_mistake_that_stops_no_product_is_only_said(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    folder.write("agents/slow.toml", "role = \"painter\"");
    folder.write("agents/README.md", "What they are for");
    let (_, ignored) = folder.start(&pool).await.unwrap();
    let [ignored] = &*ignored else {
        panic!("{ignored:?}");
    };
    assert!(ignored.contains("agents/slow.toml"), "{ignored}");
    assert!(ignored.contains("unknown variant `painter`"), "{ignored}");
}

#[sqlx::test]
async fn no_product_builds_in_the_hidden_checks_of_another(pool: PgPool) {
    let site = changed(PRODUCT, "ada/poggle-checks", "ada/shop-checks");
    let shop = changed(&site, "ada/site", "ada/poggle-checks");
    let folder = Folder::new(&[("poggle", PRODUCT), ("shop", &shop)]);
    let file = folder.0.join("products/shop/product.toml");
    assert_names(&folder.error(&pool).await, &file, "holds hidden checks");
    assert_eq!(versions(&pool, "poggle").await.len(), 0);

    // A version that was valid does not help when its repo now holds hidden checks.
    let alone = Folder::new(&[("shop", &shop)]);
    alone.start(&pool).await.unwrap();
    let broken = changed(&shop, "image", "picture");
    folder.write("products/shop/product.toml", &broken);
    assert_names(&folder.error(&pool).await, &file, "unknown field");
    let no_workflow = changed(&shop, "standard", "quick");
    let hides = changed(&no_workflow, "ada/shop-checks", "ada/poggle");
    let other = Folder::new(&[("shop", &hides)]);
    let hiding = other.0.join("products/shop/product.toml");
    assert_names(&other.error(&pool).await, &hiding, "no workflow `quick`");
}

#[sqlx::test]
async fn a_folder_that_holds_no_product_is_a_mistake(pool: PgPool) {
    let wrong_name = Folder::new(&[("Poggle", PRODUCT)]);
    let no_file = Folder::new(&[]);
    create_dir_all(no_file.0.join("products/poggle")).unwrap();
    for (folder, mistake) in [
        (Folder::new(&[]), "it holds no product"),
        (wrong_name, "its name is not the name of a product"),
        (no_file, "cannot read it"),
    ] {
        let error = folder.error(&pool).await;
        assert!(error.contains(mistake), "{error}");
    }
}

#[sqlx::test]
async fn a_product_that_cannot_be_read_is_named(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    let shop = folder.0.join("products/shop");
    symlink("nowhere", &shop).unwrap();
    let file = shop.join("product.toml");
    assert_names(&folder.error(&pool).await, &file, "cannot read it: ");
}

#[sqlx::test]
async fn a_new_login_of_the_person_who_starts_core_changes_no_owner(pool: PgPool) {
    let folder = Folder::new(&[("poggle", PRODUCT)]);
    folder.start(&pool).await.unwrap();
    let renamed = Login::parse("lovelace").unwrap();
    let factory = Factory::read(&folder.0).unwrap();
    let chosen = factory.choose(&pool, &renamed, GitHub::SYSTEM).await;
    let account = on_github("7");
    let ada = people::enroll_account(&pool, &renamed, &account).await;
    let ada = ada.unwrap();
    let products = chosen.unwrap().save(&pool, ada).await.unwrap();
    assert!(products.iter().all(|product| product.owner == ada));
}

#[sqlx::test]
async fn an_owner_that_core_does_not_know_is_a_mistake(pool: PgPool) {
    let bobs = changed(PRODUCT, "Ada", "Bob");
    let folder = Folder::new(&[("poggle", &bobs)]);
    let file = folder.0.join("products/poggle/product.toml");
    let unknown = "core does not know the owner `Bob`";
    assert_names(&folder.error(&pool).await, &file, unknown);
    enroll(&pool, "bob").await;
    let unlinked = "core does not know the account of the owner `Bob`";
    assert_names(&folder.error(&pool).await, &file, unlinked);
}
