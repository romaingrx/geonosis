#[path = "build/commit.rs"]
mod commit;

use std::path::Path;

fn main() {
    println!(
        "cargo:rustc-env=GEONOSIS_COMMIT={}",
        commit::commit(Path::new("."))
    );

    // `migrate!` does not see a new file by itself.
    for path in [
        "build",
        "build.rs",
        "migrations",
        "src",
        "../api/src",
        "../kernel/src",
        "../../Cargo.lock",
    ] {
        println!("cargo:rerun-if-changed={path}");
    }
    // Changes with each commit and checkout.
    if let Some(log) = commit::git(Path::new("."), &["rev-parse", "--git-path", "logs/HEAD"]) {
        println!("cargo:rerun-if-changed={log}");
    }
}
