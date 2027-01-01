//! The files that a part changes, for a person who reads them.

use api::code::{ChangedFile, FileChange};
use kernel::repos::Difference;
use serde::Deserialize;

use super::{GitHub, api::GitHubError};

/// GitHub compares no more files, and does not say that there are more.
const FILE_LIMIT: usize = 300;

pub(crate) struct PartFiles {
    pub(crate) files: Vec<ChangedFile>,
    /// False when there can be more files.
    pub(crate) is_whole: bool,
}

#[derive(Deserialize)]
struct FilesAnswer {
    files: Vec<FileAnswer>,
}

#[derive(Deserialize)]
struct FileAnswer {
    filename: String,
    #[serde(flatten)]
    status: FileStatus,
    additions: u32,
    deletions: u32,
    patch: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "status", rename_all = "lowercase")]
enum FileStatus {
    Added,
    Copied,
    Modified,
    Changed,
    Unchanged,
    Removed,
    Renamed { previous_filename: String },
}

impl GitHub {
    pub(crate) async fn files(&self, part: &Difference) -> Result<PartFiles, GitHubError> {
        let repository = self.repository(&part.repo)?;
        let found: FilesAnswer = repository.compare(&part.base, part.head.as_str()).await?;
        Ok(PartFiles {
            is_whole: found.files.len() < FILE_LIMIT,
            files: found.files.into_iter().map(ChangedFile::from).collect(),
        })
    }
}

impl FileAnswer {
    /// GitHub can cut the patch of a large file.
    fn has_every_line(&self, patch: &str) -> bool {
        let count = |signs: &[char]| patch.lines().filter(|line| line.starts_with(signs)).count();
        let hunks = patch.lines().filter(|line| line.starts_with("@@ "));
        let (before, after): (Vec<usize>, Vec<usize>) = hunks.filter_map(hunk_sizes).unzip();
        u32::try_from(count(&['+'])) == Ok(self.additions)
            && u32::try_from(count(&['-'])) == Ok(self.deletions)
            && count(&['-', ' ']) == before.iter().sum::<usize>()
            && count(&['+', ' ']) == after.iter().sum::<usize>()
    }
}

/// The lines before and after a hunk, from `@@ -7,3 +7,4 @@`. One line has no number.
fn hunk_sizes(header: &str) -> Option<(usize, usize)> {
    let mut ranges = header.split(' ').skip(1);
    let mut size = || match ranges.next()?.split_once(',') {
        Some((_, lines)) => lines.parse().ok(),
        None => Some(1),
    };
    Some((size()?, size()?))
}

impl From<FileAnswer> for ChangedFile {
    fn from(mut file: FileAnswer) -> Self {
        let patch = file.patch.take();
        Self {
            patch: patch.filter(|patch| file.has_every_line(patch)),
            path: file.filename,
            change: match file.status {
                FileStatus::Added | FileStatus::Copied => FileChange::Added,
                FileStatus::Modified | FileStatus::Changed | FileStatus::Unchanged => {
                    FileChange::Modified
                }
                FileStatus::Removed => FileChange::Removed,
                FileStatus::Renamed { previous_filename } => FileChange::Renamed {
                    from: previous_filename,
                },
            },
            added: file.additions,
            removed: file.deletions,
        }
    }
}
