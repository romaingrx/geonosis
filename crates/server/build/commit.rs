use std::{path::Path, process::Command};

pub(crate) fn commit(folder: &Path) -> String {
    let Some(commit) = git(folder, &["rev-parse", "HEAD"]) else {
        return "unknown".to_owned();
    };
    match git(folder, &["status", "--porcelain"]).as_deref() {
        Some("") => commit,
        _ => format!("{commit}-dirty"),
    }
}

pub(crate) fn git(folder: &Path, command: &[&str]) -> Option<String> {
    let mut git = Command::new("git");
    let output = git.current_dir(folder).args(command).output().ok()?;
    let text = String::from_utf8(output.stdout).ok()?;
    output.status.success().then(|| text.trim().to_owned())
}
