//! The conversations of agents, one file for each run. Nothing here deletes one.

use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufRead as _, BufReader, ErrorKind, Read as _, Seek as _, SeekFrom, Write as _},
    path::{Path, PathBuf},
    process::Command,
};

use api::runs::ConversationPiece;
use kernel::ids::RunId;
use thiserror::Error;
use tokio::task::spawn_blocking;
use uuid::Uuid;

use crate::{keys::Key as _, pages::Slice};

/// What [`ConversationPiece::End`] is in a file. In a text, its quotes look different.
const END: &[u8] = b"{\"kind\":\"end\"}\n";

#[derive(Clone, Debug)]
pub struct Conversations {
    folder: PathBuf,
    limits: Limits,
}

/// In bytes.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub of_run: u64,
    /// Postgres needs the disk too.
    pub free_disk: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            of_run: 200_000_000,
            free_disk: 10_000_000_000,
        }
    }
}

#[derive(Debug, Error)]
pub(crate) enum AppendError {
    #[error("this part starts at {position}, but core has only {size} bytes")]
    Gap { position: u64, size: u64 },
    #[error("core keeps at most {0} bytes of the conversation of a run")]
    LongRun(u64),
    #[error("only {free} bytes of the disk are free, and core leaves {limit}")]
    FullDisk { free: u64, limit: u64 },
    #[error("cannot save a conversation: {0}")]
    Failed(#[from] io::Error),
}

#[derive(Debug, Error)]
pub(crate) enum ReadError {
    #[error("core has nothing of this conversation")]
    Missing,
    #[error("this cursor did not come from this conversation")]
    Cursor,
    #[error("cannot read a conversation: {0}")]
    Failed(#[from] io::Error),
}

/// A piece, and where the next one starts.
#[derive(Debug)]
pub(crate) struct Placed {
    pub(crate) piece: ConversationPiece,
    pub(crate) next: u64,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Extent {
    pub(crate) bytes: u64,
    pub(crate) is_complete: bool,
}

impl Conversations {
    /// # Errors
    ///
    /// Returns an error when core cannot write there.
    pub fn open(folder: PathBuf, limits: Limits) -> io::Result<Self> {
        fs::create_dir_all(&folder)?;
        let probe = folder.join(format!("probe-{}", Uuid::new_v4()));
        File::create(&probe)?;
        fs::remove_file(probe)?;
        Ok(Self { folder, limits })
    }

    /// Returns where the next part starts. The same part can come twice, and core can have
    /// stopped in the middle of it.
    pub(crate) async fn append(
        &self,
        run: RunId,
        position: u64,
        pieces: &[ConversationPiece],
    ) -> Result<u64, AppendError> {
        let (path, folder, limits) = (self.path(run), self.folder.clone(), self.limits);
        let mut lines = Vec::new();
        for piece in pieces {
            serde_json::to_writer(&mut lines, piece).map_err(io::Error::from)?;
            lines.push(b'\n');
        }
        let append = move || append(&path, position, &lines, limits, &folder);
        spawn_blocking(append).await.map_err(io::Error::from)?
    }

    pub(crate) async fn read(
        &self,
        run: RunId,
        slice: &Slice<u64>,
    ) -> Result<Vec<Placed>, ReadError> {
        let path = self.path(run);
        let (start, count) = (slice.after.unwrap_or_default(), slice.rows());
        let read = move || read(&path, start, count);
        spawn_blocking(read).await.map_err(io::Error::from)?
    }

    /// None when core has nothing of it.
    pub(crate) async fn extent(&self, run: RunId) -> io::Result<Option<Extent>> {
        let path = self.path(run);
        spawn_blocking(move || extent(&path)).await?
    }

    fn path(&self, run: RunId) -> PathBuf {
        self.folder.join(format!("{}.jsonl", run.uuid()))
    }
}

fn append(
    path: &Path,
    position: u64,
    lines: &[u8],
    limits: Limits,
    folder: &Path,
) -> Result<u64, AppendError> {
    // Also when core then refuses the part, so that the run does not look as if it said nothing.
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    // An earlier request with the same part can still be writing.
    file.lock()?;
    let size = file.metadata()?.len();
    let known = size
        .checked_sub(position)
        .ok_or(AppendError::Gap { position, size })?;
    let known = usize::try_from(known).unwrap_or(usize::MAX);
    let end = position.saturating_add(lines.len().try_into().map_err(io::Error::other)?);
    let Some(missing @ [_, ..]) = lines.get(known..) else {
        return Ok(end);
    };
    if end > limits.of_run {
        return Err(AppendError::LongRun(limits.of_run));
    }
    let free = free_disk(folder)?;
    if free < limits.free_disk {
        let limit = limits.free_disk;
        return Err(AppendError::FullDisk { free, limit });
    }
    file.write_all(missing)?;
    file.sync_data()?;
    Ok(end)
}

/// In bytes. The standard library cannot tell.
fn free_disk(folder: &Path) -> io::Result<u64> {
    let output = Command::new("df").args(["-P", "-k"]).arg(folder).output()?;
    let kilobytes: Option<u64> = String::from_utf8_lossy(&output.stdout)
        .lines()
        .nth(1)
        .and_then(|disk| disk.split_whitespace().nth(3)?.parse().ok());
    kilobytes
        .map(|free| free.saturating_mul(1024))
        .ok_or_else(|| io::Error::other("df does not say how much of the disk is free"))
}

fn open(path: &Path) -> io::Result<Option<File>> {
    match File::open(path) {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        file => file.map(Some),
    }
}

/// A last line without its end is still being written, or core stopped in the middle of it.
fn read(path: &Path, start: u64, count: i64) -> Result<Vec<Placed>, ReadError> {
    let mut file = open(path)?.ok_or(ReadError::Missing)?;
    if let Some(before) = start.checked_sub(1) {
        file.seek(SeekFrom::Start(before))?;
        let mut end = [0];
        match file.read_exact(&mut end) {
            Ok(()) if end == *b"\n" => {}
            Err(error) if error.kind() != ErrorKind::UnexpectedEof => return Err(error.into()),
            Ok(()) | Err(_) => return Err(ReadError::Cursor),
        }
    }
    let mut file = BufReader::new(file);
    let mut next = start;
    let mut pieces = Vec::new();
    for _ in 0..count {
        let mut line = Vec::new();
        let bytes = file.read_until(b'\n', &mut line)?;
        if !line.ends_with(b"\n") {
            break;
        }
        next = next.saturating_add(bytes.try_into().map_err(io::Error::other)?);
        let piece = serde_json::from_slice(&line).map_err(io::Error::from)?;
        pieces.push(Placed { piece, next });
    }
    Ok(pieces)
}

fn extent(path: &Path) -> io::Result<Option<Extent>> {
    let Some(mut file) = open(path)? else {
        return Ok(None);
    };
    let bytes = file.metadata()?.len();
    let end = u64::try_from(END.len()).map_err(io::Error::other)?;
    let mut last = Vec::new();
    file.seek(SeekFrom::Start(bytes.saturating_sub(end)))?;
    file.take(end).read_to_end(&mut last)?;
    Ok(Some(Extent {
        bytes,
        is_complete: last == END,
    }))
}
