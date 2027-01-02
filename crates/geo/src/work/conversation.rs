//! Sends the conversation of an agent to core while the agent works. Nothing that goes wrong
//! here stops the agent.

use std::{
    collections::BTreeMap,
    convert::Infallible,
    future::pending,
    io::{self, ErrorKind, SeekFrom},
    iter,
    path::{Path, PathBuf},
    slice,
    time::Duration,
};

use api::{
    checks::FilePath,
    runs::{ConversationPart, ConversationPiece, RunConversation},
};
use thiserror::Error;
use tokio::{
    fs::File,
    io::{AsyncReadExt as _, AsyncSeekExt as _},
    select,
    sync::watch,
    time::{error::Elapsed, sleep},
};

use super::outbox::{Outbox, Unsent, in_time};
use crate::{core::Core, harness::Harness, reason::reason, token::without_tokens};

/// Between the looks after an event, because a harness can save a line after it tells of it.
const PAUSES: [Duration; 5] = [
    SOON,
    SOON,
    Duration::from_millis(500),
    Duration::from_secs(1),
    Duration::from_secs(3),
];

/// An event does not put off a look that comes so soon.
const SOON: Duration = Duration::from_millis(250);

/// Until core gets again what it did not take.
const BEFORE_NEXT_TRY: Duration = Duration::from_secs(2);

#[derive(Debug, Error)]
enum Lost {
    #[error(transparent)]
    Unsent(#[from] Unsent),
    #[error("cannot read the files of the harness")]
    Files(#[from] io::Error),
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
    outbox: Outbox<'a, ConversationPart>,
    harness: &'a dyn Harness,
    /// How much of each file was read.
    read: BTreeMap<PathBuf, u64>,
    is_lost: bool,
}

impl<'a> Conversation<'a> {
    pub(super) const fn new(core: &'a Core, harness: &'a dyn Harness) -> Self {
        Self {
            outbox: Outbox::new(core),
            harness,
            read: BTreeMap::new(),
            is_lost: false,
        }
    }

    /// Never ends, so that only the agent decides how long it works. Dropping the future loses
    /// nothing.
    pub(super) async fn follow(&mut self, mut events: watch::Receiver<()>) -> Infallible {
        let mut pauses = slice::Iter::default();
        let lost = loop {
            let pause = match pauses.next() {
                Some(pause) => *pause,
                None if self.outbox.has_waiting() => BEFORE_NEXT_TRY,
                None => {
                    // It fails only when the agent is done.
                    drop(events.changed().await);
                    pauses = PAUSES.iter();
                    continue;
                }
            };
            select! {
                () = sleep(pause) => {}
                Ok(()) = events.changed(), if pause > SOON => {
                    pauses = PAUSES.iter();
                    continue;
                }
            }
            match self.send_new(Until::LastLine).await {
                Ok(()) => {}
                Err(Lost::Unsent(error)) if error.can_go_away() => {}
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
        let sent = in_time(left, self.send_rest()).await;
        if let Err(lost) = sent {
            log(&lost);
        }
    }

    async fn send_rest(&mut self) -> Result<(), Lost> {
        self.send_new(Until::End).await?;
        // Nothing was said, or the harness did not save it.
        if self.outbox.is_untouched() {
            return Ok(());
        }
        self.outbox.add([ConversationPiece::End]);
        Ok(self.outbox.send().await?)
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
            self.outbox
                .add(pieces(&new.text).map(|text| ConversationPiece::Text {
                    file: name.clone(),
                    text: text.to_owned(),
                }));
            self.read.insert(path, new.end);
        }
        Ok(self.outbox.send().await?)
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
    if unread > RunConversation::MAX_BYTES {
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
        let longest = rest
            .split_at(rest.floor_char_boundary(ConversationPiece::MAX_TEXT_BYTES))
            .0;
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
