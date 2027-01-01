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
        let count = |sign| patch.lines().filter(|line| line.starts_with(sign)).count();
        [('+', self.additions), ('-', self.deletions)]
            .into_iter()
            .all(|(sign, expected)| u32::try_from(count(sign)) == Ok(expected))
    }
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
