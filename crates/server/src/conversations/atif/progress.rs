//! How far core is with one file.

use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read as _, Seek as _, SeekFrom, Write as _},
    mem,
    path::{Path, PathBuf},
};

use api::{atif::AtifRecord, runs::KeptPiece};

use super::super::{
    Pieces,
    harness::{Harness, Translator},
    records,
};
use crate::journal::{Limits, free_disk, lines, open, starts_line};

/// An agent can make a short line that becomes a long record. Nothing that a harness writes gets
/// this much longer.
const MOST_TIMES_LONGER: u64 = 3;

/// Core writes when it has this many bytes.
const BATCH: usize = 1 << 20;

pub(super) struct Progress {
    translator: Translator,
    /// Of the raw lines, in bytes.
    read: u64,
    /// In bytes, also when the file had them before.
    made: u64,
    /// What is not in the file yet.
    batch: Vec<u8>,
    /// How long the raw file was when its run was over without an end. The translator has given
    /// up what waited, so it cannot go on when a last part still comes.
    finished_at: Option<u64>,
    limits: Limits,
    folder: PathBuf,
    target: Target,
}

struct Target {
    file: File,
    /// Only a whole file takes the place of one from another translator.
    new: Option<PathBuf>,
}

/// The files of a run, and what core knows about it.
pub(super) struct Source {
    pub(super) raw: PathBuf,
    pub(super) atif: PathBuf,
    pub(super) harness: Harness,
    /// No more raw lines come.
    pub(super) is_over: bool,
}

/// Gives nothing when no more can come.
pub(super) fn catch_up(
    source: &Source,
    before: Option<Progress>,
    folder: &Path,
    limits: Limits,
) -> io::Result<Option<Progress>> {
    let Source {
        raw,
        atif,
        harness,
        is_over,
    } = source;
    let Some(file) = open(raw)? else {
        return Ok(None);
    };
    let size = file.metadata()?.len();
    let mut now = match before {
        Some(now) if now.finished_at == Some(size) => return Ok(Some(now)),
        Some(now) if now.finished_at.is_none() => now,
        _ if is_from(atif, *harness)? && ends(atif)? => return Ok(None),
        _ => Progress::start(atif, *harness, folder, limits)?,
    };
    // Another core can still be at work on it, while this one takes its place.
    now.target.file.lock()?;
    let has_ended = now.translate(raw, *harness)?;
    if *is_over && !has_ended {
        let rest = now.translator.finish();
        now.add(&rest)?;
        now.finished_at = Some(size);
    }
    now.write()?;
    now.target.file.sync_data()?;
    if let Some(new) = now.target.new.take() {
        fs::rename(new, atif)?;
    }
    now.target.file.unlock()?;
    Ok((!has_ended).then_some(now))
}

impl Progress {
    fn start(path: &Path, harness: Harness, folder: &Path, limits: Limits) -> io::Result<Self> {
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
            batch: Vec::new(),
            finished_at: None,
            limits,
            folder: folder.to_owned(),
            target: Target { file, new },
        })
    }

    /// Returns whether the conversation has its end.
    fn translate(&mut self, raw: &Path, harness: Harness) -> io::Result<bool> {
        if self.made == 0 {
            self.add(&[records::meta(harness)])?;
        }
        loop {
            let lines = lines(raw, self.read, u16::MAX).map_err(io::Error::other)?;
            let pieces = Pieces::from(lines);
            if pieces.items.is_empty() {
                return Ok(false);
            }
            for piece in pieces.items {
                if matches!(piece, KeptPiece::End) {
                    let rest = self.translator.finish();
                    self.add(&rest)?;
                    self.add(&[records::end()])?;
                    return Ok(true);
                }
                let records = self.translator.take(piece);
                self.add(&records)?;
            }
            self.read = pieces.next;
        }
    }

    fn add(&mut self, records: &[AtifRecord]) -> io::Result<()> {
        for record in records {
            self.batch.extend(line_of(record)?);
            if self.batch.len() >= BATCH {
                self.write()?;
            }
        }
        Ok(())
    }

    /// Keeps what the file has already. Core can have stopped in the middle of a write.
    fn write(&mut self) -> io::Result<()> {
        let batch = mem::take(&mut self.batch);
        let most = u64::try_from(batch.len()).map_err(io::Error::other)?;
        let made = self.made.saturating_add(most);
        let file = &mut self.target.file;
        file.seek(SeekFrom::Start(self.made))?;
        let mut has = Vec::new();
        file.take(most).read_to_end(&mut has)?;
        if has != batch {
            self.limits.allow(made, most, &self.folder)?;
            file.set_len(self.made)?;
            file.seek(SeekFrom::Start(self.made))?;
            file.write_all(&batch)?;
        }
        self.made = made;
        Ok(())
    }
}

impl Limits {
    fn allow(self, size: u64, more: u64, folder: &Path) -> io::Result<()> {
        let most = self.of_run.saturating_mul(MOST_TIMES_LONGER);
        if size > most {
            let reason = format!("core keeps at most {most} bytes of ATIF of a run");
            return Err(io::Error::other(reason));
        }
        let free = free_disk(folder)?;
        if free.saturating_sub(more) < self.free_disk {
            let limit = self.free_disk;
            let reason = format!("only {free} bytes of the disk are free, and core leaves {limit}");
            return Err(io::Error::other(reason));
        }
        Ok(())
    }
}

fn line_of(record: &AtifRecord) -> io::Result<Vec<u8>> {
    let mut line = serde_json::to_vec(record)?;
    line.push(b'\n');
    Ok(line)
}

/// Whether the file is from the translator of today.
pub(super) fn is_from(path: &Path, harness: Harness) -> io::Result<bool> {
    let Some(mut file) = open(path)? else {
        return Ok(false);
    };
    has_next(&mut file, &line_of(&records::meta(harness))?)
}

fn ends(path: &Path) -> io::Result<bool> {
    let Some(mut file) = open(path)? else {
        return Ok(false);
    };
    let end = line_of(&records::end())?;
    let most = u64::try_from(end.len()).map_err(io::Error::other)?;
    let Some(start) = file.metadata()?.len().checked_sub(most) else {
        return Ok(false);
    };
    Ok(starts_line(&mut file, start)? && has_next(&mut file, &end)?)
}

fn has_next(file: &mut File, expected: &[u8]) -> io::Result<bool> {
    let most = u64::try_from(expected.len()).map_err(io::Error::other)?;
    let mut has = Vec::new();
    file.take(most).read_to_end(&mut has)?;
    Ok(has == expected)
}
