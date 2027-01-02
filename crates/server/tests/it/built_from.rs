use std::{fs, path::Path};

use sqlx::PgPool;

use self::commit::{commit, git};
use crate::{settings::Folder, work::Work};

#[path = "../../build/commit.rs"]
mod commit;

#[sqlx::test]
async fn a_run_holds_the_commit_that_core_was_built_from(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.until_running(|_| true).await;
    let saved: String = sqlx::query_scalar("select core_version from run")
        .fetch_one(&work.pool)
        .await
        .unwrap();
    assert_eq!(saved, env!("GEONOSIS_COMMIT"));
    let head = git(Path::new("."), &["rev-parse", "HEAD"]).unwrap();
    assert_eq!(saved.trim_end_matches("-dirty"), head);
}

#[test]
fn a_build_from_changed_files_says_so() {
    let folder = Folder::new(&[]);
    let git = |command: &[&str]| git(&folder.0, command).unwrap();
    git(&["init"]);
    git(&["config", "user.name", "Ada"]);
    git(&["config", "user.email", "ada@example.com"]);
    git(&["config", "commit.gpgsign", "false"]);
    git(&["add", "--all"]);
    git(&["commit", "--message", "Start"]);
    let head = git(&["rev-parse", "HEAD"]);
    assert_eq!(commit(&folder.0), head);
    fs::write(folder.0.join("new.rs"), "").unwrap();
    assert_eq!(commit(&folder.0), format!("{head}-dirty"));
}

#[test]
fn a_build_without_git_names_no_commit() {
    assert_eq!(commit(Path::new("/")), "unknown");
}
