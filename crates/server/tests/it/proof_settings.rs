//! How a product says what proves its changes.

use kernel::{repos::Repo, runs::Role};
use server::{products::Product, setups::Proof};
use sqlx::{AssertSqlSafe, PgPool};

use crate::{
    assignment::is_plan,
    settings::{Folder, PRODUCT, WORKFLOW, assert_names, changed, versions},
    work::{Work, hidden_checks},
};

const REPO_CHECKS: &str = r#"
workflow = "review"
owner = "Ada"
repos = ["ada/poggle", "ada/site"]
proof = "repo-checks"
image = "geonosis.test/poggle"
"#;
const FILE: &str = "products/poggle/product.toml";

/// It also has a workflow without a checker.
fn folder(product: &str) -> Folder {
    let folder = Folder::new(&[("poggle", product)]);
    let review = changed(WORKFLOW, "checker = \"checker\"\n", "");
    folder.write("workflows/review.toml", &review);
    folder
}

async fn first_product(folder: &Folder, pool: &PgPool) -> Product {
    let (products, ignored) = folder.start(pool).await.unwrap();
    assert_eq!(ignored, [""; 0]);
    products.iter().next().unwrap().clone()
}

#[sqlx::test]
async fn a_product_can_go_without_hidden_checks(pool: PgPool) {
    let product = first_product(&folder(REPO_CHECKS), &pool).await;
    assert_eq!(product.hidden_checks, None);
    let saved = versions(&pool, "poggle").await.pop().unwrap();
    assert_eq!(saved.settings.proof, Proof::RepoChecks);
    assert_eq!(saved.agents.of(Role::Checker), None);
}

/// Every wrong way to say it, with a part of what core answers.
fn mistakes() -> Vec<(String, &'static str)> {
    let half = "hidden checks need a `checks_repo` and a whole `program`";
    let both = "`proof = \"repo-checks\"` goes without a `checks_repo`";
    let hidden = |from: &str, to: &str| changed(PRODUCT, from, to);
    let of_repo = |from: &str, to: &str| changed(REPO_CHECKS, from, to);
    let program = "program = { build = \"make\", path = \"out/poggle\" }";
    vec![
        (hidden("checks_repo = \"ada/poggle-checks\"\n", ""), half),
        (hidden(program, ""), half),
        (hidden("build = \"make\", ", ""), half),
        (hidden(", path = \"out/poggle\"", ""), half),
        (of_repo("proof = \"repo-checks\"\n", ""), half),
        // Another mistake never hides it.
        (
            hidden("checks_repo = \"ada/poggle-checks\"\n", "").replace("standard", "other"),
            half,
        ),
        (
            of_repo("image", "checks_repo = \"ada/poggle-checks\"\nimage"),
            both,
        ),
        (format!("{REPO_CHECKS}{program}"), both),
        (
            of_repo("repo-checks", "repo-check"),
            "unknown variant `repo-check`",
        ),
        (
            hidden("standard", "review"),
            "hidden checks need a `checker`",
        ),
        (of_repo("review", "standard"), "goes without a `checker`"),
        (
            format!("{REPO_CHECKS}agents = {{ checker = \"checker\" }}"),
            "goes without a `checker`",
        ),
    ]
}

#[sqlx::test]
async fn a_mistake_about_the_proof_stops_core(pool: PgPool) {
    for (text, mistake) in mistakes() {
        let folder = folder(&text);
        assert_names(&folder.error(&pool).await, &folder.0.join(FILE), mistake);
    }
    assert_eq!(versions(&pool, "poggle").await.len(), 0);

    // No saved version helps, because nobody may guess what the owner wanted.
    for (saved, product) in [(1, PRODUCT), (2, REPO_CHECKS)] {
        folder(product).start(&pool).await.unwrap();
        for (text, mistake) in mistakes() {
            let folder = folder(&text);
            assert_names(&folder.error(&pool).await, &folder.0.join(FILE), mistake);
        }
        assert_eq!(versions(&pool, "poggle").await.len(), saved);
    }
}

/// The mistakes say nothing about the proof.
#[sqlx::test]
async fn a_mistake_never_brings_back_a_version_without_hidden_checks(pool: PgPool) {
    folder(REPO_CHECKS).start(&pool).await.unwrap();
    for (from, to, mistake) in [
        ("standard", "standrad", "no workflow"),
        ("\"make\"", "\"\"", "build"),
        ("geonosis.test/poggle", "", "image"),
        ("owner", "onwer", "onwer"),
    ] {
        let folder = folder(&changed(PRODUCT, from, to));
        assert_names(&folder.error(&pool).await, &folder.0.join(FILE), mistake);
    }
    let same = folder(&changed(REPO_CHECKS, "review", "reveiw"));
    let (_, ignored) = same.start(&pool).await.unwrap();
    assert_eq!(ignored.len(), 1);
}

#[sqlx::test]
async fn a_saved_version_that_lost_its_hidden_checks_is_no_version(pool: PgPool) {
    folder(PRODUCT).start(&pool).await.unwrap();
    sqlx::raw_sql("alter table setup_version disable trigger user")
        .execute(&pool)
        .await
        .unwrap();
    for lost in ["{agents,checker}", "{settings,checks_repo}"] {
        sqlx::query("update setup_version set content = content #- $1::text[]")
            .bind(lost)
            .execute(&pool)
            .await
            .unwrap();
        let error = folder(PRODUCT).error(&pool).await;
        assert!(error.contains("hidden checks need"), "{error}");
    }
}

#[sqlx::test]
async fn nobody_builds_in_hidden_checks_that_any_open_issue_uses(pool: PgPool) {
    folder(PRODUCT).start(&pool).await.unwrap();
    let mut work = Work::new(pool.clone()).await;
    work.until_running(is_plan).await;
    let other = changed(PRODUCT, "poggle-checks", "other-checks");
    folder(&other).start(&pool).await.unwrap();
    work.issue = work.another_issue().await;
    work.until_running(is_plan).await;
    for checks in ["ada/poggle-checks", "ada/other-checks"] {
        let folder = folder(&changed(REPO_CHECKS, "ada/site", checks));
        let error = folder.error(&pool).await;
        assert_names(&error, &folder.0.join(FILE), "holds hidden checks");
    }
}

#[sqlx::test]
async fn open_issues_keep_the_repo_of_their_hidden_checks(pool: PgPool) {
    folder(PRODUCT).start(&pool).await.unwrap();
    let mut work = Work::new(pool.clone()).await;
    work.until_running(is_plan).await;
    let folder = folder(REPO_CHECKS);
    let product = first_product(&folder, &pool).await;
    assert_eq!(product.hidden_checks, Some(hidden_checks()));

    // Nobody builds in them meanwhile.
    let builds_there = changed(REPO_CHECKS, "ada/site", "ada/poggle-checks");
    folder.write(FILE, &builds_there);
    assert_names(
        &folder.error(&pool).await,
        &folder.0.join(FILE),
        "holds hidden checks",
    );

    folder.write(FILE, REPO_CHECKS);
    sqlx::query("update issue set state = 'closed', dropped_because = 'Done'")
        .execute(&pool)
        .await
        .unwrap();
    let later = first_product(&folder, &pool).await;
    assert_eq!(later.hidden_checks, None);
    let repos: Vec<_> = later.repos.iter().map(Repo::as_str).collect();
    assert_eq!(repos, ["ada/poggle", "ada/site"]);
}

#[sqlx::test]
async fn issues_from_before_keep_their_hidden_checks(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    work.until_running(is_plan).await;
    for script in [
        include_str!("before_setups.sql"),
        include_str!("../../migrations/0019_create_setup.sql"),
    ] {
        sqlx::raw_sql(script).execute(&pool).await.unwrap();
    }
    // A connection remembers the types from before.
    let pool = PgPool::connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();
    let new = folder(REPO_CHECKS);
    let mistake = "issues started with hidden checks";
    for state in [
        "state = 'closed', dropped_because = 'Done'",
        "state = 'plan', dropped_because = null",
    ] {
        sqlx::raw_sql(AssertSqlSafe(format!("update issue set {state}")))
            .execute(&pool)
            .await
            .unwrap();
        assert_names(&new.error(&pool).await, &new.0.join(FILE), mistake);
    }

    folder(PRODUCT).start(&pool).await.unwrap();
    let product = first_product(&new, &pool).await;
    assert_eq!(product.hidden_checks, Some(hidden_checks()));
}
