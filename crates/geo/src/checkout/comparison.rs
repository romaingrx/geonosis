//! What changed in a checkout, also without a commit. The agent can use git at the same time, so
//! nothing here writes into its `.git`.

use std::{
    io,
    path::{Path, PathBuf},
};

use api::code::{ChangedFile, FileChange};
use tokio::fs;

use super::{Checkout, GitError, bytes, command};
use crate::token::without_tokens;

/// The repo and the agent can set others.
const SETTINGS: [&str; 12] = [
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "core.safecrlf=false",
    // Git reads no lines of a larger file.
    "-c",
    "core.bigFileThreshold=1m",
    "-c",
    "diff.suppressBlankEmpty=false",
    "-c",
    "diff.orderFile=/dev/null",
];

/// With `-z`, git gives each name as it is.
const DIFF: [&str; 15] = [
    "diff",
    "-z",
    "--raw",
    "--numstat",
    "--patch",
    "--unified=3",
    "--inter-hunk-context=0",
    "--find-renames",
    "--no-relative",
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--ignore-submodules",
    "--src-prefix=a/",
    "--dst-prefix=b/",
];

/// Otherwise the code of a folder that git does not ignore yet takes the memory of the pod.
const MOST_BYTES: u64 = 16 * 1024 * 1024;
const MOST_FILES: usize = 2000;

pub(crate) struct Comparison {
    repo: PathBuf,
    base: String,
    /// The index as it was before the agent started.
    start: PathBuf,
    index: PathBuf,
    objects: PathBuf,
}

impl Comparison {
    /// Keeps what it needs in `folder`, which has to be outside of the checkout.
    pub(crate) async fn new(checkout: &Checkout, folder: &Path) -> Result<Self, GitError> {
        let comparison = Self {
            repo: checkout.folder.clone(),
            base: checkout.base.0.clone(),
            start: folder.join("start"),
            index: folder.join("index"),
            objects: folder.join("objects"),
        };
        fs::create_dir_all(&comparison.objects).await?;
        copy(&checkout.folder.join(".git/index"), &comparison.start).await?;
        Ok(comparison)
    }

    /// Every file that is not as it was at the start, without those that git ignores now.
    pub(crate) async fn changed(&self) -> Result<Vec<ChangedFile>, GitError> {
        // A comparison that was dropped leaves it.
        let lock = self.index.with_extension("lock");
        if fs::try_exists(&lock).await? {
            fs::remove_file(lock).await?;
        }
        copy(&self.start, &self.index).await?;
        let others = ["ls-files", "--others", "--exclude-standard", "-z"];
        let others = self.git(&others).await?;
        // Git cannot add a repo in the repo that has no commit yet.
        let without_repos: Vec<_> = String::from_utf8_lossy(&others)
            .split_terminator('\0')
            .filter_map(|other| other.strip_suffix('/'))
            .map(|repo| format!(":(exclude,top,literal){repo}"))
            .collect();
        let mut add = vec!["add", "--intent-to-add", "--", "."];
        add.extend(without_repos.iter().map(String::as_str));
        self.git(&add).await?;
        let mut diff = DIFF.to_vec();
        diff.extend([self.base.as_str(), "--"]);
        let output = self.git(&diff).await?;
        let output = without_tokens(&String::from_utf8_lossy(&output));
        let files = files(&output);
        if files.len() > MOST_FILES {
            return Err(GitError::Large);
        }
        Ok(files)
    }

    async fn git(&self, arguments: &[&str]) -> Result<Vec<u8>, GitError> {
        let mut with_settings = SETTINGS.to_vec();
        with_settings.extend(arguments);
        let mut command = command(&self.repo, &with_settings);
        command
            .env("GIT_INDEX_FILE", &self.index)
            .env("GIT_OBJECT_DIRECTORY", &self.objects)
            .env(
                "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                self.repo.join(".git/objects"),
            );
        bytes(command, arguments, MOST_BYTES).await
    }
}

/// Git looks again at a file that is as new as its index, so the copy has to be as old.
async fn copy(from: &Path, to: &Path) -> io::Result<()> {
    fs::copy(from, to).await?;
    let changed_at = fs::metadata(from).await?.modified()?;
    let copied = fs::File::options().write(true).open(to).await?;
    copied.into_std().await.set_modified(changed_at)
}

/// Reads the list of the files, then the count of lines of each, and then the patches, all in the
/// same order.
fn files(output: &str) -> Vec<ChangedFile> {
    let mut rest = output;
    let mut listed = Vec::new();
    while rest.starts_with(':') {
        let status = field(&mut rest).rsplit(' ').next().unwrap_or_default();
        listed.push(match status.chars().next() {
            Some('R') => {
                let from = field(&mut rest).to_owned();
                (FileChange::Renamed { from }, field(&mut rest), 1)
            }
            Some('A') => (FileChange::Added, field(&mut rest), 1),
            Some('D') => (FileChange::Removed, field(&mut rest), 1),
            // It became a link, or is one no more. Git prints that as a removed and an added file.
            Some('T') => (FileChange::Modified, field(&mut rest), 2),
            _ => (FileChange::Modified, field(&mut rest), 1),
        });
    }
    let mut counted = Vec::new();
    for (change, path, patches) in listed {
        let counts = field(&mut rest);
        if matches!(change, FileChange::Renamed { .. }) {
            field(&mut rest);
            field(&mut rest);
        }
        // Git counts nothing in a binary file.
        let mut counts = counts.split('\t').map(|count| count.parse().unwrap_or(0));
        let (added, removed) = (counts.next(), counts.next());
        counted.push((change, path, patches, added, removed));
    }
    // A line of a file always has a sign in front.
    let mut patches = rest.split("\ndiff --git ");
    counted
        .into_iter()
        .map(|(change, path, count, added, removed)| {
            let own: Vec<_> = patches.by_ref().take(count).collect();
            let patch = match own.as_slice() {
                [one] => hunks(one),
                _ => None,
            };
            ChangedFile {
                path: path.to_owned(),
                change,
                added: added.unwrap_or_default(),
                removed: removed.unwrap_or_default(),
                patch,
            }
        })
        .collect()
}

fn field<'a>(rest: &mut &'a str) -> &'a str {
    let (field, after) = rest.split_once('\0').unwrap_or((rest, ""));
    *rest = after;
    field
}

fn hunks(patch: &str) -> Option<String> {
    let (_, hunks) = patch.split_once("\n@@ ")?;
    let hunks = hunks.strip_suffix('\n').unwrap_or(hunks);
    // Core takes no U+0000.
    Some(format!("@@ {hunks}").replace('\0', "\u{FFFD}"))
}
