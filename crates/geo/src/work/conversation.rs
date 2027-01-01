//! Sends the conversation of an agent to core while the agent works. Nothing that goes wrong
//! here stops the agent.

use std::{
    collections::{BTreeMap, VecDeque},
    convert::Infallible,
    future::pending,
    io::{self, ErrorKind, SeekFrom},
    iter,
    path::{Path, PathBuf},
    time::Duration,
};

use api::{
    checks::FilePath,
    runs::{ConversationPart, ConversationPiece},
};
use thiserror::Error;
use tokio::{
    fs::File,
    io::{AsyncReadExt as _, AsyncSeekExt as _},
    time::{error::Elapsed, sleep, timeout},
};

use crate::{
    core::{Core, CoreError},
    harness::Harness,
    reason::reason,
    token::without_tokens,
};

const PAUSE: Duration = Duration::from_secs(2);

/// How long core may keep the result waiting for the rest of a conversation.
const LAST_PARTS: Duration = Duration::from_mins(1);

const PIECE_BYTES: usize = 64 * 1024;

/// Of the JSON. It stays below what core reads of one request.
const PART_BYTES: usize = 1024 * 1024;

/// Core keeps no more of a whole run.
const UNREAD_BYTES: u64 = 200_000_000;

#[derive(Debug, Error)]
enum Lost {
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error("cannot read the files of the harness")]
    Files(#[from] io::Error),
    #[error("a piece is no JSON")]
    Json(#[from] serde_json::Error),
    #[error("the harness made {} shorter", .0.display())]
    Shorter(PathBuf),
    #[error("{} has too much at once", .0.display())]
    TooMuch(PathBuf),
    #[error("core cannot keep {}: {why}", path.display())]
    Path { path: PathBuf, why: &'static str },
    #[error("core did not take the rest in time")]
    Late(#[from] Elapsed),
}

#[derive(Clone, Copy)]
enum Until {
    /// The harness can still be writing what comes after it.
    LastLine,
    End,
}

pub(super) struct Conversation<'a> {
    core: &'a Core,
    harness: &'a dyn Harness,
    /// How much of each file was read.
    read: BTreeMap<PathBuf, u64>,
    /// What core did not confirm yet.
    waiting: VecDeque<ConversationPiece>,
    position: u64,
    is_lost: bool,
}

impl<'a> Conversation<'a> {
    pub(super) const fn new(core: &'a Core, harness: &'a dyn Harness) -> Self {
        Self {
            core,
            harness,
            read: BTreeMap::new(),
            waiting: VecDeque::new(),
            position: 0,
            is_lost: false,
        }
    }

    /// Never ends, so that only the agent decides how long it works. Dropping the future loses
    /// nothing.
    pub(super) async fn follow(&mut self) -> Infallible {
        let lost = loop {
            sleep(PAUSE).await;
            match self.send_new(Until::LastLine).await {
                Ok(()) => {}
                Err(Lost::Core(error)) if error.can_go_away() => {}
                Err(lost) => break lost,
            }
        };
        self.is_lost = true;
        log(&lost);
        pending().await
    }

    /// Sends the rest, and says that nothing comes after it. `left` is the time of the run.
    pub(super) async fn finish(mut self, left: Duration) {
        if self.is_lost {
            return;
        }
        let limit = left.div_f32(2.0).min(LAST_PARTS);
        let sent = timeout(limit, self.send_rest()).await;
        if let Err(lost) = sent.map_err(Lost::from).flatten() {
            log(&lost);
        }
    }

    async fn send_rest(&mut self) -> Result<(), Lost> {
        self.send_new(Until::End).await?;
        // Nothing was said, or the harness did not save it.
        if self.position == 0 {
            return Ok(());
        }
        self.waiting.push_back(ConversationPiece::End);
        self.send().await
    }

    async fn send_new(&mut self, until: Until) -> Result<(), Lost> {
        let session = self.harness.session().await?;
        for path in session.files {
            let start = self.read.get(&path).copied().unwrap_or_default();
            let Some(new) = read(&session.folder.join(&path), start, until).await? else {
                continue;
            };
            let name = FilePath::try_from(path.to_string_lossy().into_owned()).map_err(|why| {
                Lost::Path {
                    path: path.clone(),
                    why,
                }
            })?;
            self.waiting
                .extend(pieces(&new.text).map(|text| ConversationPiece::Text {
                    file: name.clone(),
                    text: text.to_owned(),
                }));
            self.read.insert(path, new.end);
        }
        self.send().await
    }

    async fn send(&mut self) -> Result<(), Lost> {
        while !self.waiting.is_empty() {
            let part = self.next_part()?;
            // When this answer gets lost, the next part starts at the same place again.
            self.position = self.core.keep(&part).await?.next;
            self.waiting.drain(..part.pieces.len());
        }
        Ok(())
    }

    fn next_part(&self) -> serde_json::Result<ConversationPart> {
        let mut pieces = Vec::new();
        let mut room = PART_BYTES;
        for piece in &self.waiting {
            let bytes = serde_json::to_vec(piece)?.len();
            let Some(rest) = room.checked_sub(bytes) else {
                break;
            };
            room = rest;
            pieces.push(piece.clone());
        }
        Ok(ConversationPart {
            position: self.position,
            pieces,
        })
    }
}

struct New {
    text: String,
    end: u64,
}

/// What came into the file after `start`. None when there is nothing new.
async fn read(path: &Path, start: u64, until: Until) -> Result<Option<New>, Lost> {
    let mut file = match File::open(path).await {
        Err(error) if error.kind() == ErrorKind::NotFound && start == 0 => return Ok(None),
        file => file?,
    };
    let size = file.metadata().await?.len();
    let unread = size
        .checked_sub(start)
        .ok_or_else(|| Lost::Shorter(path.to_owned()))?;
    if unread > UNREAD_BYTES {
        return Err(Lost::TooMuch(path.to_owned()));
    }
    file.seek(SeekFrom::Start(start)).await?;
    let mut bytes = Vec::new();
    file.take(unread).read_to_end(&mut bytes).await?;
    if matches!(until, Until::LastLine) {
        let is_end = |byte: &u8| *byte == b'\n';
        let lines = bytes.iter().rposition(is_end);
        bytes.truncate(lines.map_or(0, |last| last.saturating_add(1)));
    }
    let end = u64::try_from(bytes.len()).map_err(io::Error::other)?;
    // Core takes no U+0000.
    let text = String::from_utf8_lossy(&bytes).replace('\0', "\u{FFFD}");
    Ok((end > 0).then(|| New {
        text: without_tokens(&text),
        end: start.saturating_add(end),
    }))
}

/// Each one ends at the end of a line if it can.
fn pieces(text: &str) -> impl Iterator<Item = &str> {
    let mut rest = text;
    iter::from_fn(move || {
        let longest = rest.split_at(rest.floor_char_boundary(PIECE_BYTES)).0;
        let end = if longest.len() == rest.len() {
            rest.len()
        } else {
            longest
                .rfind('\n')
                .map_or(longest.len(), |last| last.saturating_add(1))
        };
        let (piece, later) = rest.split_at(end);
        rest = later;
        (!piece.is_empty()).then_some(piece)
    })
}

#[expect(clippy::print_stderr, reason = "it is the log of the pod")]
fn log(lost: &Lost) {
    eprintln!("the conversation stays incomplete: {}", reason(lost));
}
