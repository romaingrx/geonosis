//! The same conversations in ATIF, one more file for each run. Core makes it from the raw lines
//! alone, so it can make it again at any time.

use std::{
    collections::HashMap,
    fmt,
    fs::{self, File, OpenOptions},
    io::{self, Read as _, Seek as _, SeekFrom, Write as _},
    path::{Path, PathBuf},
    str::FromStr,
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

use api::{
    atif::{AtifDocument, AtifExtension, AtifMeta, AtifRecord, AtifVersion, Object},
    runs::KeptPiece,
};
use kernel::ids::RunId;
use serde_json::json;
use tokio::{sync, task::spawn_blocking};

use super::{
    Conversations, ReadError, free_disk,
    harness::{Harness, Translator},
    lines, open, read, starts_line,
};
use crate::pages::Slice;

const NAMESPACE: &str = "https://github.com/romaingrx/geonosis";

/// How many pieces core translates before it writes.
const PIECES: u16 = 100;

/// Without a new part, core forgets how far it is, and starts from the first line again.
const IDLE: Duration = Duration::from_mins(10);

/// Those at work. Only one at a time translates a run.
#[derive(Clone, Default)]
pub(super) struct Translations(Arc<Mutex<HashMap<RunId, Translation>>>);

struct Translation {
    used: Instant,
    progress: Arc<sync::Mutex<Option<Progress>>>,
}

struct Progress {
    translator: Translator,
    /// What it read of the raw lines.
    read: u64,
    /// What it made of them, also when the file had it before.
    made: u64,
    target: Target,
}

struct Target {
    file: File,
    /// Until the new one has everything, people read the one from an older translator.
    new: Option<PathBuf>,
}

/// Where the next record starts. Another translator puts it elsewhere.
#[derive(Clone, Copy)]
pub(crate) struct Cursor {
    version: u16,
    position: u64,
}

pub(crate) struct Records {
    pub(crate) items: Vec<AtifRecord>,
    pub(crate) next: Cursor,
    /// Why core could not translate everything that it has.
    pub(crate) behind: Option<io::Error>,
}

impl fmt::Debug for Translations {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Translations").finish_non_exhaustive()
    }
}

impl fmt::Display for Cursor {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}-{}", self.version, self.position)
    }
}

impl FromStr for Cursor {
    type Err = ReadError;

    fn from_str(text: &str) -> Result<Self, ReadError> {
        let (version, position) = text.split_once('-').ok_or(ReadError::Cursor)?;
        let cursor = || {
            Some(Self {
                version: version.parse().ok()?,
                position: position.parse().ok()?,
            })
        };
        cursor().ok_or(ReadError::Cursor)
    }
}

impl Translations {
    fn of(&self, run: RunId) -> Arc<sync::Mutex<Option<Progress>>> {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.retain(|_, one| one.used.elapsed() < IDLE || Arc::strong_count(&one.progress) > 1);
        let one = all.entry(run).or_insert_with(|| Translation {
            used: Instant::now(),
            progress: Arc::default(),
        });
        one.used = Instant::now();
        Arc::clone(&one.progress)
    }
}

impl Conversations {
    /// Translates what is new.
    pub(crate) async fn translate(&self, run: RunId, harness: Harness) -> io::Result<()> {
        let mut progress = self.translations.of(run).lock_owned().await;
        let conversations = self.clone();
        spawn_blocking(move || conversations.catch_up(run, harness, &mut progress)).await?
    }

    pub(crate) async fn read_atif(
        &self,
        run: RunId,
        harness: Harness,
        slice: &Slice<Cursor>,
    ) -> Result<Records, ReadError> {
        let version = harness.version();
        let start = match slice.after {
            Some(cursor) if cursor.version != version => return Err(ReadError::Cursor),
            after => after.map_or(0, |cursor| cursor.position),
        };
        let behind = self.translate(run, harness).await.err();
        // So that no other request changes the file.
        let progress = self.translations.of(run).lock_owned().await;
        let (path, raw, count) = (self.atif_path(run), self.path(run), slice.limit());
        let is_behind = behind.is_some();
        let found = spawn_blocking(move || {
            let _progress = progress;
            open(&raw)?.ok_or(ReadError::Missing)?;
            // When this fails too, `behind` has the reason already.
            if is_behind && !is_from(&path, harness).unwrap_or_default() {
                return Ok((Vec::new(), start));
            }
            lines(&path, start, count)
        });
        let (lines, next) = found.await.map_err(io::Error::from)??;
        Ok(Records {
            items: lines.iter().map(|line| record(line)).collect(),
            next: Cursor {
                version,
                position: next,
            },
            behind,
        })
    }

    fn atif_path(&self, run: RunId) -> PathBuf {
        self.path(run).with_extension("atif-e.jsonl")
    }

    fn catch_up(
        &self,
        run: RunId,
        harness: Harness,
        progress: &mut Option<Progress>,
    ) -> io::Result<()> {
        let (raw, path) = (self.path(run), self.atif_path(run));
        if open(&raw)?.is_none() {
            return Ok(());
        }
        // After an error, core cannot know what is in the file, so it starts again.
        let mut now = match progress.take() {
            Some(now) => now,
            None if is_from(&path, harness)? && ends(&path)? => return Ok(()),
            None => Progress::start(&path, harness)?,
        };
        // Another core can still be at work on it, while this one takes its place.
        now.target.file.lock()?;
        if now.made == 0 {
            now.write(&[meta(harness)], || self.has_room())?;
        }
        let mut has_ended = false;
        loop {
            let pieces = read(&raw, now.read, PIECES).map_err(io::Error::other)?;
            if pieces.items.is_empty() {
                break;
            }
            let mut records = Vec::new();
            for piece in pieces.items {
                let is_end = matches!(piece, KeptPiece::End);
                records.append(&mut now.translator.take(piece));
                if is_end {
                    records.push(end());
                    has_ended = true;
                }
            }
            now.write(&records, || self.has_room())?;
            now.read = pieces.next;
        }
        now.target.file.sync_data()?;
        if let Some(new) = now.target.new.take() {
            fs::rename(new, &path)?;
        }
        now.target.file.unlock()?;
        *progress = (!has_ended).then_some(now);
        Ok(())
    }

    fn has_room(&self) -> io::Result<()> {
        let free = free_disk(&self.folder)?;
        if free < self.limits.free_disk {
            return Err(io::Error::other(format!(
                "only {free} bytes of the disk are free, and core leaves {}",
                self.limits.free_disk
            )));
        }
        Ok(())
    }
}

impl Progress {
    fn start(path: &Path, harness: Harness) -> io::Result<Self> {
        let is_old = open(path)?.is_some() && !is_from(path, harness)?;
        let new = is_old.then(|| path.with_extension("new"));
        let file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .truncate(false)
            .open(new.as_deref().unwrap_or(path))?;
        Ok(Self {
            translator: harness.translator(),
            read: 0,
            made: 0,
            target: Target { file, new },
        })
    }

    /// Keeps what the file has already. Core can have stopped in the middle of a write.
    fn write(
        &mut self,
        records: &[AtifRecord],
        has_room: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<()> {
        let mut bytes = Vec::new();
        for record in records {
            serde_json::to_writer(&mut bytes, record)?;
            bytes.push(b'\n');
        }
        let most = u64::try_from(bytes.len()).map_err(io::Error::other)?;
        let file = &mut self.target.file;
        file.seek(SeekFrom::Start(self.made))?;
        let mut has = Vec::new();
        file.take(most).read_to_end(&mut has)?;
        if has != bytes {
            has_room()?;
            file.set_len(self.made)?;
            file.seek(SeekFrom::Start(self.made))?;
            file.write_all(&bytes)?;
        }
        self.made = self.made.saturating_add(most);
        Ok(())
    }
}

fn is_from(path: &Path, harness: Harness) -> io::Result<bool> {
    let Some(file) = open(path)? else {
        return Ok(false);
    };
    let mut expected = serde_json::to_vec(&meta(harness))?;
    expected.push(b'\n');
    let most = u64::try_from(expected.len()).map_err(io::Error::other)?;
    let mut has = Vec::new();
    file.take(most).read_to_end(&mut has)?;
    Ok(has == expected)
}

fn ends(path: &Path) -> io::Result<bool> {
    let Some(mut file) = open(path)? else {
        return Ok(false);
    };
    let mut expected = serde_json::to_vec(&end())?;
    expected.push(b'\n');
    let most = u64::try_from(expected.len()).map_err(io::Error::other)?;
    let Some(start) = file.metadata()?.len().checked_sub(most) else {
        return Ok(false);
    };
    let mut has = Vec::new();
    let is_line = starts_line(&mut file, start)?;
    file.take(most).read_to_end(&mut has)?;
    Ok(is_line && has == expected)
}

fn record(line: &[u8]) -> AtifRecord {
    serde_json::from_slice(line).unwrap_or_else(|_| ours("broken"))
}

fn meta(harness: Harness) -> AtifRecord {
    let made_by = json!({"harness": harness.name(), "translator": harness.version()});
    AtifRecord::Meta {
        meta: AtifMeta {
            schema_version: AtifVersion::V2_0,
            document_type: AtifDocument::Events,
            extensions: Object::from_iter([(NAMESPACE.to_owned(), made_by)]),
        },
    }
}

/// Nothing is missing before it, and nothing comes after it.
fn end() -> AtifRecord {
    ours("end")
}

fn ours(kind: &str) -> AtifRecord {
    AtifRecord::Extension {
        trajectory_id: None,
        extension: AtifExtension {
            namespace: NAMESPACE.to_owned(),
            data: Object::from_iter([("kind".to_owned(), json!(kind))]),
        },
    }
}
