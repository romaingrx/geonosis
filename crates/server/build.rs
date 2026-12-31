#[path = "build/commit.rs"]
mod commit;

use std::path::Path;

fn main() {
    println!(
        "cargo:rustc-env=GEONOSIS_COMMIT={}",
        commit::commit(Path::new("."))
    );

    for path in [
        "build",
        "build.rs",
        "Cargo.toml",
        "migrations", // `migrate!` does not see a new file by itself.
        "src",
        "../api/Cargo.toml",
        "../api/src",
        "../kernel/Cargo.toml",
        "../kernel/src",
        "../../.cargo",
        "../../.sqlx",
        "../../Cargo.lock",
        "../../Cargo.toml",
    ] {
        println!("cargo:rerun-if-changed={path}");
    }
    // Changes with each commit and checkout.
    if let Some(log) = commit::git(Path::new("."), &["rev-parse", "--git-path", "logs/HEAD"]) {
        println!("cargo:rerun-if-changed={log}");
    }
}
