//! What a pod sends when it pushes. Only one kind of push goes on to GitHub.

use std::{error::Error, str, sync::Arc, time::SystemTimeError};

use futures_util::{
    Stream, StreamExt as _, TryStreamExt as _,
    stream::{self, BoxStream},
};
use kernel::commits::CommitHash;
use thiserror::Error;
use tokio::sync::Mutex;

use super::packets::{FLUSH, LENGTH, packet};
use crate::runs::NotOpen;

pub(super) const REPORT: &str = "report-status side-band-64k";
const COMMAND_LIMIT: usize = 1000;

type Stopped = Box<dyn Error + Send + Sync>;
type Parts = BoxStream<'static, Result<Vec<u8>, Stopped>>;

#[derive(Debug, Error)]
pub(super) enum PushError {
    #[error("the pod stopped its push: {0}")]
    Stopped(#[from] Stopped),
    #[error("a push can have {0} bytes at most")]
    TooLarge(usize),
    #[error(transparent)]
    NotAtWork(#[from] NotOpen),
    #[error(transparent)]
    Clock(#[from] SystemTimeError),
}

/// The body of a push. It can still be read after GitHub took only a part of it.
#[derive(Clone)]
pub(super) struct Sent(Arc<Mutex<Parts>>);

pub(super) enum Command {
    /// git asks with an empty push if it may send a large one.
    Empty,
    /// It is not one new commit for this branch. Holds the name that git asked for.
    Refused(String),
    Allowed(Vec<u8>),
}

impl Sent {
    pub(super) fn new<E: Into<Stopped> + 'static>(
        parts: impl Stream<Item = Result<Vec<u8>, E>> + Send + 'static,
    ) -> Self {
        Self(Arc::new(Mutex::new(parts.map_err(Into::into).boxed())))
    }

    async fn next(&self) -> Result<Option<Vec<u8>>, Stopped> {
        self.0.lock().await.try_next().await
    }

    /// Reads the command in front of the pack. `name` is the only ref that may change.
    pub(super) async fn command(&self, name: &str) -> Result<Command, PushError> {
        let mut start = Vec::new();
        while start.len() < COMMAND_LIMIT
            && let Some(part) = self.next().await?
        {
            start.extend(part);
        }
        if start == FLUSH.as_bytes() {
            return Ok(Command::Empty);
        }
        let (command, rest) = first_line(&start).unwrap_or_default();
        let mut words = command.splitn(3, ' ');
        let (old, new, asked) = (words.next(), words.next(), words.next());
        // A second command would stand in place of the end of the list.
        let pack = rest.strip_prefix(FLUSH.as_bytes());
        Ok(match (old.and_then(commit), new.and_then(commit), pack) {
            (Some(old), Some(new), Some(pack)) if !is_zero(&new) && asked == Some(name) => {
                let ours = packet(&format!(
                    "{} {} {name}\0 {REPORT}",
                    old.as_str(),
                    new.as_str()
                ));
                Command::Allowed([ours.as_bytes(), FLUSH.as_bytes(), pack].concat())
            }
            _ => Command::Refused(asked.unwrap_or(name).to_owned()),
        })
    }

    pub(super) fn up_to_limit(
        &self,
        start: Vec<u8>,
        limit: usize,
    ) -> impl Stream<Item = Result<Vec<u8>, PushError>> + Send + 'static {
        let sent = self.clone();
        stream::try_unfold((Some(start), limit), move |(start, left)| {
            let sent = sent.clone();
            async move {
                let part = match start {
                    Some(start) => Some(start),
                    None => sent.next().await?,
                };
                let Some(part) = part else {
                    return Ok(None);
                };
                let left = left
                    .checked_sub(part.len())
                    .ok_or(PushError::TooLarge(limit))?;
                Ok(Some((part, (None, left))))
            }
        })
    }

    /// git looks at no answer before it sent everything.
    pub(super) async fn skip_rest(&self) -> Result<(), PushError> {
        while self.next().await?.is_some() {}
        Ok(())
    }
}

fn commit(hash: &str) -> Option<CommitHash> {
    CommitHash::parse(hash).ok()
}

/// git deletes a ref with a new hash of only zeros.
fn is_zero(hash: &CommitHash) -> bool {
    hash.as_str().bytes().all(|byte| byte == b'0')
}

fn first_line(start: &[u8]) -> Option<(&str, &[u8])> {
    let (length, _) = start.split_at_checked(LENGTH)?;
    let length = usize::from_str_radix(str::from_utf8(length).ok()?, 16).ok()?;
    let (line, rest) = start.split_at_checked(length)?;
    let (command, _) = str::from_utf8(line.get(LENGTH..)?).ok()?.split_once('\0')?;
    Some((command, rest))
}
