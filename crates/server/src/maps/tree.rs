use std::{
    collections::BTreeMap,
    fs,
    io::ErrorKind,
    path::Path,
    process::{Command, Stdio},
};

use kernel::commits::CommitHash;

use super::MapError;

/// The files of a repo, by their path from its root. They are data: reading them starts
/// no program of the repo and loads none of its settings.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Tree(BTreeMap<String, Vec<u8>>);

impl FromIterator<(String, Vec<u8>)> for Tree {
    fn from_iter<T: IntoIterator<Item = (String, Vec<u8>)>>(files: T) -> Self {
        Self(files.into_iter().collect())
    }
}

impl Tree {
    /// The files as they are now, without the ones that git ignores.
    ///
    /// # Errors
    ///
    /// Returns an error when git or a file cannot be read.
    pub fn of_folder(root: &Path) -> Result<Self, MapError> {
        let list = run(git(root).args([
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
        ]))?;
        let mut files = BTreeMap::new();
        for path in names(&list)? {
            let file = root.join(&path);
            let content = match fs::symlink_metadata(&file) {
                // Git keeps the target of a link as its content.
                Ok(found) if found.is_symlink() => {
                    fs::read_link(&file).map(|target| target.into_os_string().into_encoded_bytes())
                }
                Ok(found) if found.is_dir() => return Err(other_repo(&path)),
                Ok(_) => fs::read(&file),
                // It is deleted, and git does not know it yet.
                Err(error) if error.kind() == ErrorKind::NotFound => continue,
                Err(error) => Err(error),
            };
            let content = content.map_err(|source| MapError::File {
                path: path.clone(),
                source,
            })?;
            files.insert(path, content);
        }
        Ok(Self(files))
    }

    /// The full name of the current commit.
    ///
    /// # Errors
    ///
    /// Returns an error when the folder has no commit.
    pub fn head(root: &Path) -> Result<CommitHash, MapError> {
        let name = run(git(root).args(["rev-parse", "--verify", "HEAD^{commit}"]))?;
        CommitHash::parse(String::from_utf8_lossy(&name).trim())
            .map_err(|_error| MapError::GitAnswer)
    }

    /// The files of a commit.
    ///
    /// # Errors
    ///
    /// Returns an error when git does not know the commit.
    pub fn of_commit(root: &Path, commit: &str) -> Result<Self, MapError> {
        // Both commands read this one tree, also when the name of the commit moves.
        let tree = format!("{commit}^{{tree}}");
        let tree = run(git(root).args(["rev-parse", "--verify", "--end-of-options", &tree]))?;
        let tree = String::from_utf8_lossy(&tree).trim().to_owned();
        let paths = names(&run(git(root).args([
            "ls-tree",
            "-r",
            "-z",
            "--name-only",
            &tree,
        ]))?)?;
        let mut ids = git(root)
            .args(["ls-tree", "-r", "--format=%(objectname)", &tree])
            .stdout(Stdio::piped())
            .spawn()
            .map_err(MapError::Start)?;
        let input = ids.stdout.take().ok_or(MapError::GitAnswer)?;
        let contents = run(git(root).args(["cat-file", "--batch"]).stdin(input))?;
        if !ids.wait().map_err(MapError::Start)?.success() {
            return Err(MapError::GitAnswer);
        }

        let mut rest = contents.as_slice();
        let mut files = BTreeMap::new();
        for path in paths {
            let content = next_object(&mut rest).ok_or_else(|| other_repo(&path))?;
            files.insert(path, content.to_vec());
        }
        Ok(Self(files))
    }

    pub(super) fn paths(&self) -> impl Iterator<Item = &str> {
        self.0.keys().map(String::as_str)
    }

    pub(super) fn files(&self) -> impl Iterator<Item = (&str, &[u8])> {
        self.0
            .iter()
            .map(|(path, content)| (path.as_str(), content.as_slice()))
    }

    pub(super) fn get(&self, path: &str) -> Option<&[u8]> {
        self.0.get(path).map(Vec::as_slice)
    }

    /// # Errors
    ///
    /// Returns an error when the file is not UTF-8 text.
    pub fn text(&self, path: &str) -> Result<Option<String>, MapError> {
        self.get(path)
            .map(|content| decode(path, content))
            .transpose()
    }
}

pub(super) fn decode(path: &str, content: &[u8]) -> Result<String, MapError> {
    String::from_utf8(content.to_vec()).map_err(|source| MapError::NotText {
        path: path.to_owned(),
        source,
    })
}

/// Reads `<id> blob <size>`, a line break, the content and a line break.
fn next_object<'a>(rest: &mut &'a [u8]) -> Option<&'a [u8]> {
    let end = rest.iter().position(|byte| *byte == b'\n')?;
    let (header, after) = rest.split_at_checked(end)?;
    let header = str::from_utf8(header).ok()?;
    let (_, size) = header.split_once(" blob ")?;
    let (content, after) = after
        .strip_prefix(b"\n")?
        .split_at_checked(size.parse().ok()?)?;
    *rest = after.strip_prefix(b"\n")?;
    Some(content)
}

fn other_repo(path: &str) -> MapError {
    MapError::Untrue(vec![format!(
        "`{path}` is another git repo, so its files cannot be checked"
    )])
}

fn no_text(name: &[u8]) -> MapError {
    let name = String::from_utf8_lossy(name);
    MapError::Untrue(vec![format!("the name of the file `{name}` is no text")])
}

fn names(list: &[u8]) -> Result<Vec<String>, MapError> {
    list.split(|byte| *byte == 0)
        .filter(|name| !name.is_empty())
        .map(|name| String::from_utf8(name.to_vec()).map_err(|error| no_text(error.as_bytes())))
        .collect()
}

fn git(root: &Path) -> Command {
    let mut command = Command::new("git");
    // A setting of the repo could start a program or show another commit.
    command
        .current_dir(root)
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .args(["-c", "core.fsmonitor=false"]);
    command
}

fn run(command: &mut Command) -> Result<Vec<u8>, MapError> {
    let output = command.output().map_err(MapError::Start)?;
    if output.status.success() {
        Ok(output.stdout)
    } else {
        let reason = String::from_utf8_lossy(&output.stderr);
        Err(MapError::Git(reason.trim().to_owned()))
    }
}
