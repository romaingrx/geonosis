//! Sends the code of a build to core while the agent changes it. Nothing that goes wrong here
//! stops the agent.

use std::{
    collections::BTreeMap, convert::Infallible, future::pending, path::Path, time::Duration,
};

use api::{
    code::{ChangedFile, CodePart, CodePiece},
    repos::RepoName,
    times::Timestamp,
};
use thiserror::Error;
use time::OffsetDateTime;
use tokio::{
    sync::watch,
    time::{Instant, error::Elapsed, sleep, timeout},
};

use super::outbox::{Outbox, Unsent, in_time};
use crate::{
    checkout::{Checkout, Comparison, GitError},
    core::Core,
    reason::reason,
};

const PAUSE: Duration = Duration::from_secs(2);

/// On top of [`PAUSE`], because a command can change files for long without an event.
const LONGEST_WAIT: Duration = Duration::from_secs(6);

/// Core takes the code for old when it hears nothing for [`CodePart::SILENCE`].
const LONGEST_SILENCE: Duration = PAUSE.saturating_add(LONGEST_WAIT);

/// Of the JSON. Nobody reads a longer one.
const MOST_PATCH_BYTES: usize = 256 * 1024;

#[derive(Debug, Error)]
enum Lost {
    #[error(transparent)]
    Git(#[from] GitError),
    #[error(transparent)]
    Unsent(#[from] Unsent),
    #[error("core did not take the rest in time")]
    Late(#[from] Elapsed),
}

pub(super) struct LiveCode<'a> {
    outbox: Outbox<'a, CodePart>,
    repo: &'a RepoName,
    comparison: Comparison,
    /// What differed before the agent started, such as line ends.
    start: BTreeMap<String, ChangedFile>,
    /// The newest piece of each file says this.
    told: BTreeMap<String, ChangedFile>,
    sent_at: Option<Instant>,
    is_refused: bool,
}

impl<'a> LiveCode<'a> {
    /// None when it cannot work. `folder` has to be outside of the checkout.
    pub(super) async fn start(
        core: &'a Core,
        repo: &'a RepoName,
        checkout: &Checkout,
        folder: &Path,
    ) -> Option<Self> {
        let started = async {
            let comparison = Comparison::new(checkout, folder).await?;
            let start = by_path(comparison.changed().await?);
            Ok::<_, GitError>((comparison, start))
        };
        match started.await {
            Ok((comparison, start)) => Some(Self {
                outbox: Outbox::new(core),
                repo,
                comparison,
                start,
                told: BTreeMap::new(),
                sent_at: None,
                is_refused: false,
            }),
            Err(error) => {
                log(&error.into());
                None
            }
        }
    }

    /// Never ends, so that only the agent decides how long it works. Dropping the future loses
    /// nothing.
    pub(super) async fn follow(&mut self, mut events: watch::Receiver<()>) -> Infallible {
        let mut was_lost = false;
        let refused = loop {
            match self.send_new().await {
                Ok(()) => was_lost = false,
                Err(Lost::Unsent(error)) if !error.can_go_away() => break error,
                Err(_) if was_lost => {}
                Err(lost) => {
                    was_lost = true;
                    log(&lost);
                }
            }
            sleep(PAUSE).await;
            drop(timeout(LONGEST_WAIT, events.changed()).await);
        };
        self.is_refused = true;
        log(&refused.into());
        pending().await
    }

    /// Sends the rest, and says that nothing comes after it. `left` is the time of the run.
    pub(super) async fn finish(mut self, left: Duration) {
        if self.is_refused {
            return;
        }
        let sent = in_time(left, async {
            let mut compared = self.compare().await;
            if matches!(compared, Err(GitError::Failed { .. })) {
                // A file can go away while git reads it.
                sleep(PAUSE).await;
                compared = self.compare().await;
            }
            if compared.is_ok() {
                self.outbox.add([CodePiece::End]);
            }
            self.outbox.send().await?;
            Ok(compared.map(drop)?)
        });
        if let Err(lost) = sent.await {
            log(&lost);
        }
    }

    async fn send_new(&mut self) -> Result<(), Lost> {
        let has_new = self.compare().await?;
        if has_new {
            self.outbox.send().await?;
        } else if self
            .sent_at
            .is_none_or(|sent| sent.elapsed() >= LONGEST_SILENCE)
        {
            self.outbox.send_nothing().await?;
        } else {
            return Ok(());
        }
        self.sent_at = Some(Instant::now());
        Ok(())
    }

    /// Whether core has to hear of something.
    async fn compare(&mut self) -> Result<bool, GitError> {
        let mut now = by_path(self.comparison.changed().await?);
        now.retain(|path, file| self.start.get(path) != Some(file));
        let at = Timestamp(OffsetDateTime::now_utc());
        let changed = now
            .values()
            .filter(|file| self.told.get(&file.path) != Some(file))
            .map(|file| CodePiece::Changed {
                at,
                repo: self.repo.clone(),
                file: file.clone(),
            });
        let gone = self.told.keys().filter(|path| !now.contains_key(*path));
        let restored = gone.map(|path| CodePiece::Restored {
            at,
            repo: self.repo.clone(),
            path: path.clone(),
        });
        self.outbox.add(changed.chain(restored));
        self.told = now;
        Ok(self.outbox.has_waiting())
    }
}

fn by_path(files: Vec<ChangedFile>) -> BTreeMap<String, ChangedFile> {
    files
        .into_iter()
        .map(|file| (file.path.clone(), short(file)))
        .collect()
}

fn short(file: ChangedFile) -> ChangedFile {
    let is_short =
        |patch: &String| serde_json::to_vec(patch).is_ok_and(|json| json.len() <= MOST_PATCH_BYTES);
    ChangedFile {
        patch: file.patch.filter(is_short),
        ..file
    }
}

#[expect(clippy::print_stderr, reason = "it is the log of the pod")]
fn log(lost: &Lost) {
    eprintln!("core does not see the newest code: {}", reason(lost));
}
