//! The conversations of agents, one file for each run. Nothing here deletes one.

mod atif;
mod claude_code;
mod harness;
mod records;

use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufRead as _, BufReader, ErrorKind, Read, Seek as _, SeekFrom, Write as _},
    path::{Path, PathBuf},
    process::Command,
};

use api::runs::{ConversationPiece, KeptPiece, RunConversation};
use kernel::ids::RunId;
use thiserror::Error;
use tokio::task::spawn_blocking;
use uuid::Uuid;

use self::atif::Translations;
pub(crate) use self::{
    atif::{Cursor, Records, Writer},
    harness::Harness,
};
use crate::{keys::Key as _, pages::Slice};

/// What [`ConversationPiece::End`] is in a file. In a text, its quotes look different.
const END: &[u8] = b"{\"kind\":\"end\"}\n";

const MOST_PATH_BYTES: usize = 1024;

/// A page that has more ends early.
const PAGE_BYTES: u64 = 1 << 20;

#[derive(Clone, Debug)]
pub struct Conversations {
    folder: PathBuf,
    limits: Limits,
    translations: Translations,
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
            of_run: RunConversation::MAX_BYTES,
            free_disk: 10_000_000_000,
        }
    }
}

#[derive(Debug, Error)]
pub(crate) enum AppendError {
    #[error("this part starts at {position}, but core has only {size} bytes")]
    Gap { position: u64, size: u64 },
    #[error("this part does not continue what core has at {0}")]
    Other(u64),
    #[error("this conversation has ended")]
    Ended,
    #[error("a text has at most {} bytes", ConversationPiece::MAX_TEXT_BYTES)]
    LongText,
    #[error("the path of a file has at most {MOST_PATH_BYTES} bytes")]
    LongPath,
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

/// Some pieces, and where the next one starts.
#[derive(Debug)]
pub(crate) struct Pieces {
    pub(crate) items: Vec<KeptPiece>,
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
        Ok(Self {
            folder,
            limits,
            translations: Translations::default(),
        })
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
        for (number, piece) in (1..).zip(pieces) {
            match piece {
                ConversationPiece::Text { text, .. }
                    if text.len() > ConversationPiece::MAX_TEXT_BYTES =>
                {
                    return Err(AppendError::LongText);
                }
                ConversationPiece::Text { file, .. } if file.as_str().len() > MOST_PATH_BYTES => {
                    return Err(AppendError::LongPath);
                }
                ConversationPiece::End if number != pieces.len() => return Err(AppendError::Ended),
                ConversationPiece::Text { .. } | ConversationPiece::End => {}
            }
            serde_json::to_writer(&mut lines, piece).map_err(io::Error::from)?;
            lines.push(b'\n');
        }
        let append = move || append(&path, position, &lines, limits, &folder);
        spawn_blocking(append).await.map_err(io::Error::from)?
    }

    pub(crate) async fn read(&self, run: RunId, slice: &Slice<u64>) -> Result<Pieces, ReadError> {
        let path = self.path(run);
        let (start, count) = (slice.after.unwrap_or_default(), slice.limit());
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
    let mut file = OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .open(path)?;
    // An earlier request with the same part can still be writing.
    file.lock()?;
    let size = file.metadata()?.len();
    if position > size {
        return Err(AppendError::Gap { position, size });
    }
    // The agent can send parts too, because it can read the token of its run.
    let mut has = Vec::new();
    let is_line = starts_line(&mut file, position)?;
    let most = lines.len().try_into().map_err(io::Error::other)?;
    Read::by_ref(&mut file).take(most).read_to_end(&mut has)?;
    if !is_line || !lines.starts_with(&has) {
        return Err(AppendError::Other(position));
    }
    let end = position.saturating_add(most);
    let Some(missing @ [_, ..]) = lines.get(has.len()..) else {
        return Ok(end);
    };
    if ends(&mut file, size)? {
        return Err(AppendError::Ended);
    }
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

/// Whether a line starts at `position`. The file then reads on from there.
fn starts_line(file: &mut File, position: u64) -> io::Result<bool> {
    let Some(before) = position.checked_sub(1) else {
        file.rewind()?;
        return Ok(true);
    };
    file.seek(SeekFrom::Start(before))?;
    let mut end = Vec::new();
    file.take(1).read_to_end(&mut end)?;
    Ok(end == b"\n")
}

fn read(path: &Path, start: u64, count: u16) -> Result<Pieces, ReadError> {
    let (lines, next) = lines(path, start, count)?;
    let piece = |line: &Vec<u8>| serde_json::from_slice(line).unwrap_or(KeptPiece::Broken);
    Ok(Pieces {
        items: lines.iter().map(piece).collect(),
        next,
    })
}

/// Returns where the next one starts too. A last line without its end is still being written, or
/// core stopped in the middle of it.
fn lines(path: &Path, start: u64, count: u16) -> Result<(Vec<Vec<u8>>, u64), ReadError> {
    let mut file = open(path)?.ok_or(ReadError::Missing)?;
    if !starts_line(&mut file, start)? {
        return Err(ReadError::Cursor);
    }
    let mut file = BufReader::new(file);
    let mut next = start;
    let mut lines = Vec::new();
    for _ in 0..count {
        if next.saturating_sub(start) >= PAGE_BYTES {
            break;
        }
        let mut line = Vec::new();
        let bytes = file.read_until(b'\n', &mut line)?;
        if !line.ends_with(b"\n") {
            break;
        }
        next = next.saturating_add(bytes.try_into().map_err(io::Error::other)?);
        lines.push(line);
    }
    Ok((lines, next))
}

fn extent(path: &Path) -> io::Result<Option<Extent>> {
    let Some(mut file) = open(path)? else {
        return Ok(None);
    };
    let bytes = file.metadata()?.len();
    let is_complete = ends(&mut file, bytes)?;
    Ok(Some(Extent { bytes, is_complete }))
}

fn ends(file: &mut File, size: u64) -> io::Result<bool> {
    let end = u64::try_from(END.len()).map_err(io::Error::other)?;
    let mut last = Vec::new();
    file.seek(SeekFrom::Start(size.saturating_sub(end)))?;
    file.take(end).read_to_end(&mut last)?;
    Ok(last == END)
}
