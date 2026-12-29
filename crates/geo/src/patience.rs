use std::time::Duration;

use tokio::time::sleep;

/// Two minutes in all, so that core can start again in between.
const WAITS: [Duration; 7] = [
    Duration::from_secs(1),
    Duration::from_secs(2),
    Duration::from_secs(4),
    Duration::from_secs(8),
    Duration::from_secs(16),
    Duration::from_secs(32),
    Duration::from_mins(1),
];

/// Makes a call again when it failed for a reason that can go away by itself.
pub(crate) async fn patiently<T, E>(
    can_go_away: impl Fn(&E) -> bool,
    mut call: impl AsyncFnMut() -> Result<T, E>,
) -> Result<T, E> {
    for wait in WAITS {
        match call().await {
            Err(error) if can_go_away(&error) => sleep(wait).await,
            ended => return ended,
        }
    }
    call().await
}
