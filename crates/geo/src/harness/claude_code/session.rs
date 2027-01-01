//! Claude Code keeps `projects/<folder>/<session>.jsonl`, and beside it the folder `<session>`
//! with large results and the agents of skills. Other files there are no conversation, such as
//! its memory.

use std::{
    env, io,
    path::{Path, PathBuf},
};

use tokio::fs;

use crate::harness::Session;

pub(super) async fn session() -> io::Result<Session> {
    let home = || env::home_dir().map(|home| home.join(".claude"));
    let Some(settings) = env::var_os("CLAUDE_CONFIG_DIR")
        .map(PathBuf::from)
        .or_else(home)
    else {
        return Err(io::Error::other("the user of this pod has no home"));
    };
    let folder = settings.join("projects");
    let mut files = Vec::new();
    for project in children(&folder).await?.folders {
        let inside = children(&project).await?;
        for file in inside.files {
            if file.extension().is_some_and(|kind| kind == "jsonl") {
                files.append(&mut all_files(file.with_extension("")).await?);
                files.push(file);
            }
        }
    }
    let files = files
        .iter()
        .filter_map(|file| Some(file.strip_prefix(&folder).ok()?.to_owned()))
        .collect();
    Ok(Session { folder, files })
}

async fn all_files(folder: PathBuf) -> io::Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    let mut folders = vec![folder];
    while let Some(next) = folders.pop() {
        let mut inside = children(&next).await?;
        files.append(&mut inside.files);
        folders.append(&mut inside.folders);
    }
    Ok(files)
}

#[derive(Default)]
struct Children {
    files: Vec<PathBuf>,
    folders: Vec<PathBuf>,
}

/// Without links, because an agent could make one that leads out of the folder.
async fn children(folder: &Path) -> io::Result<Children> {
    let mut children = Children::default();
    let mut entries = match fs::read_dir(folder).await {
        // Claude Code makes a folder only when it needs one.
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(children),
        entries => entries?,
    };
    while let Some(entry) = entries.next_entry().await? {
        let kind = match entry.metadata().await {
            // Claude Code writes some files under another name first.
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            kind => kind?,
        };
        if kind.is_dir() {
            children.folders.push(entry.path());
        } else if kind.is_file() {
            children.files.push(entry.path());
        }
    }
    Ok(children)
}
