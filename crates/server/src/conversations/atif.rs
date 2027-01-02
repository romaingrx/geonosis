//! The same conversations in ATIF, one more file for each run. Core makes it from the raw lines
//! alone, so it can make it again at any time.

mod progress;

use std::{
    collections::HashMap,
    fmt, io, mem,
    path::PathBuf,
    str::FromStr,
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

use api::atif::AtifRecord;
use kernel::ids::RunId;
use tokio::{
    sync::{self, OwnedMutexGuard, Semaphore},
    task::spawn_blocking,
};

use self::progress::{Progress, Source, catch_up, is_from};
use super::{Conversations, harness::Harness, records};
use crate::{
    journal::{Lines, ReadError, lines, open},
    pages::Slice,
};

/// Without a new part, core forgets how far it is, and starts from the first line again.
const IDLE: Duration = Duration::from_mins(10);

/// Core starts from the first line after a failure too, so not for each request.
const AFTER_FAILURE: Duration = Duration::from_mins(1);

/// Those at work. Only one at a time translates a run.
#[derive(Clone, Default)]
pub(super) struct Translations(Arc<Mutex<HashMap<RunId, Translation>>>);

struct Translation {
    used: Instant,
    state: Arc<sync::Mutex<State>>,
    /// One at work, and one that waits. The second takes what came for all the others.
    in_background: Arc<Semaphore>,
}

#[derive(Default)]
enum State {
    #[default]
    New,
    At(Progress),
    Failed {
        at: Instant,
        reason: String,
    },
}

/// What runs know about themselves.
#[derive(Clone, Copy)]
pub(crate) struct Writer {
    pub(crate) harness: Harness,
    /// Its run is over, so nothing more comes.
    pub(crate) is_over: bool,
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
        let parse = |(version, position): (&str, &str)| {
            Some(Self {
                version: version.parse().ok()?,
                position: position.parse().ok()?,
            })
        };
        text.split_once('-')
            .and_then(parse)
            .ok_or(ReadError::Cursor)
    }
}

impl Translations {
    fn of(&self, run: RunId) -> (Arc<sync::Mutex<State>>, Arc<Semaphore>) {
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.retain(|_, one| one.used.elapsed() < IDLE || Arc::strong_count(&one.state) > 1);
        let one = all.entry(run).or_insert_with(|| Translation {
            used: Instant::now(),
            state: Arc::default(),
            in_background: Arc::new(Semaphore::new(2)),
        });
        one.used = Instant::now();
        (Arc::clone(&one.state), Arc::clone(&one.in_background))
    }
}

impl Conversations {
    /// Translates what is new, if nobody waits to do that already.
    pub(crate) async fn translate(&self, run: RunId, writer: Writer) -> io::Result<()> {
        let (state, in_background) = self.translations.of(run);
        let Ok(_permit) = in_background.try_acquire() else {
            return Ok(());
        };
        self.advance(run, writer, state.lock_owned().await).await
    }

    async fn advance(
        &self,
        run: RunId,
        writer: Writer,
        mut state: OwnedMutexGuard<State>,
    ) -> io::Result<()> {
        let source = Source {
            raw: self.journal.path(run),
            atif: self.atif_path(run),
            harness: writer.harness,
            is_over: writer.is_over,
        };
        let (folder, limits) = (self.journal.folder().to_owned(), self.journal.limits());
        let work = move || {
            let before = match mem::take(&mut *state) {
                State::At(progress) => Some(progress),
                State::Failed { at, reason } if at.elapsed() < AFTER_FAILURE => {
                    *state = State::Failed {
                        at,
                        reason: reason.clone(),
                    };
                    return Err(io::Error::other(reason));
                }
                State::New | State::Failed { .. } => None,
            };
            // Nobody knows what is in the file after a failure.
            let after = catch_up(&source, before, &folder, limits);
            *state = match &after {
                Ok(_) => State::New,
                Err(error) => State::Failed {
                    at: Instant::now(),
                    reason: error.to_string(),
                },
            };
            if let Some(progress) = after? {
                *state = State::At(progress);
            }
            Ok(())
        };
        spawn_blocking(work).await?
    }

    pub(crate) async fn read_atif(
        &self,
        run: RunId,
        writer: Writer,
        slice: &Slice<Cursor>,
    ) -> Result<Records, ReadError> {
        let version = writer.harness.version();
        let start = match slice.after {
            Some(cursor) if cursor.version != version => return Err(ReadError::Cursor),
            after => after.map_or(0, |cursor| cursor.position),
        };
        let (state, _) = self.translations.of(run);
        let work = self.advance(run, writer, Arc::clone(&state).lock_owned().await);
        let behind = work.await.err();
        // So that no other request changes the file.
        let guard = state.lock_owned().await;
        let (path, raw, count) = (self.atif_path(run), self.journal.path(run), slice.limit());
        let is_behind = behind.is_some();
        let found = spawn_blocking(move || {
            let _guard = guard;
            open(&raw)?.ok_or(ReadError::Missing)?;
            // When this fails too, `behind` has the reason already.
            if is_behind && !is_from(&path, writer.harness).unwrap_or_default() {
                return Ok(Lines {
                    items: Vec::new(),
                    next: start,
                });
            }
            lines(&path, start, count)
        });
        let Lines { items, next } = found.await.map_err(io::Error::from)??;
        let record =
            |line: &Vec<u8>| serde_json::from_slice(line).unwrap_or_else(|_| records::broken());
        Ok(Records {
            items: items.iter().map(record).collect(),
            next: Cursor {
                version,
                position: next,
            },
            behind,
        })
    }

    fn atif_path(&self, run: RunId) -> PathBuf {
        self.journal.path(run).with_extension("atif-e.jsonl")
    }
}
