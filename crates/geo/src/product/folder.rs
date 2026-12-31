//! The files of a folder, to and from the other pod.

use std::{
    collections::BTreeSet,
    fs::{self, Permissions},
    io::{self, Read as _},
    os::unix::fs::PermissionsExt as _,
    path::{Path, PathBuf},
};

use api::checks::{File, FilePath};
use thiserror::Error;
use uuid::Uuid;

use super::{SIZE_LIMIT, one_more};

#[derive(Debug, Error)]
pub(super) enum FolderError {
    #[error(transparent)]
    Io(#[from] io::Error),
    #[error("{} is no plain file", .0.display())]
    NotPlain(PathBuf),
    #[error("{} is an empty folder", .0.display())]
    Empty(PathBuf),
    #[error("{} has no readable name", .0.display())]
    Name(PathBuf),
    #[error("two files are at {}", .0.display())]
    SamePlace(PathBuf),
    #[error("it is larger than 16 MB")]
    TooLarge,
}

/// Goes away with everything in it.
pub(super) struct OwnFolder(PathBuf);

impl OwnFolder {
    pub(super) fn create(parent: &Path) -> io::Result<Self> {
        let path = parent.join(Uuid::new_v4().to_string());
        fs::create_dir(&path)?;
        Ok(Self(path))
    }

    pub(super) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for OwnFolder {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.0));
    }
}

/// What the files of a message may take beside its other parts.
pub(super) fn room_beside(parts: &[&[u8]]) -> Result<usize, FolderError> {
    parts
        .iter()
        .try_fold(SIZE_LIMIT, |room, part| take(room, part.len()))
}

/// Every file with its path, as long as they fit into so many bytes.
pub(super) fn read(folder: &Path, mut room: usize) -> Result<Vec<File>, FolderError> {
    let mut found = Vec::new();
    let mut folders = vec![folder.to_owned()];
    while let Some(next) = folders.pop() {
        let mut is_empty = true;
        for entry in fs::read_dir(&next)? {
            is_empty = false;
            let path = entry?.path();
            let metadata = fs::symlink_metadata(&path)?;
            if metadata.is_dir() {
                folders.push(path);
                continue;
            }
            if !metadata.is_file() {
                return Err(FolderError::NotPlain(path));
            }
            let name = name(folder, &path)?;
            room = take(room, name.as_str().len())?;
            let content = read_file(&path, room)?;
            room = take(room, content.len())?;
            found.push(File {
                path: name,
                content,
                is_executable: metadata.permissions().mode() & 0o111 != 0,
            });
        }
        if is_empty && next != folder {
            return Err(FolderError::Empty(next));
        }
    }
    Ok(found)
}

fn take(room: usize, bytes: usize) -> Result<usize, FolderError> {
    room.checked_sub(bytes).ok_or(FolderError::TooLarge)
}

fn name(folder: &Path, path: &Path) -> Result<FilePath, FolderError> {
    path.strip_prefix(folder)
        .ok()
        .and_then(Path::to_str)
        .and_then(|name| FilePath::try_from(name.to_owned()).ok())
        .ok_or_else(|| FolderError::Name(path.to_owned()))
}

/// Stops one byte after the room, however long the file is by now.
fn read_file(path: &Path, room: usize) -> io::Result<Vec<u8>> {
    let mut content = Vec::new();
    fs::File::open(path)?
        .take(one_more(room))
        .read_to_end(&mut content)?;
    Ok(content)
}

/// Brings a folder that holds exactly the files `before` to the files `after`. Checks all of
/// them first. The folder must hold no link.
pub(super) fn replace_files(
    folder: &Path,
    before: &[File],
    after: &[File],
    room: usize,
) -> Result<(), FolderError> {
    check_size(after, room)?;
    check_places(after)?;
    let (old, new): (BTreeSet<_>, BTreeSet<_>) = (before.iter().collect(), after.iter().collect());
    for file in old.difference(&new) {
        let path = folder.join(file.path.as_str());
        fs::remove_file(&path)?;
        let parents = path.ancestors().skip(1);
        for parent in parents.take_while(|parent| *parent != folder) {
            if fs::read_dir(parent)?.next().is_some() {
                break;
            }
            fs::remove_dir(parent)?;
        }
    }
    for file in new.difference(&old) {
        let path = folder.join(file.path.as_str());
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&path, &file.content)?;
        let mode = if file.is_executable { 0o755 } else { 0o644 };
        fs::set_permissions(&path, Permissions::from_mode(mode))?;
    }
    Ok(())
}

fn check_size(files: &[File], room: usize) -> Result<(), FolderError> {
    files
        .iter()
        .flat_map(|file| [file.path.as_str().len(), file.content.len()])
        .try_fold(room, take)
        .map(drop)
}

fn check_places(files: &[File]) -> Result<(), FolderError> {
    let mut paths = BTreeSet::new();
    let same_place = |path: &Path| Err(FolderError::SamePlace(path.to_owned()));
    for file in files {
        let path = Path::new(file.path.as_str());
        if !paths.insert(path) {
            return same_place(path);
        }
    }
    for path in &paths {
        if let Some(file) = path.ancestors().skip(1).find(|one| paths.contains(one)) {
            return same_place(file);
        }
    }
    Ok(())
}
