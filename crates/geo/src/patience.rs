use std::time::Duration;

use backon::ExponentialBuilder;

/// For a call to core that failed for a reason that can go away. It goes on for about two
/// minutes, so that core can start again in between.
pub(crate) const PATIENCE: ExponentialBuilder = ExponentialBuilder::new()
    .with_min_delay(Duration::from_secs(1))
    .with_max_delay(Duration::from_mins(1))
    .with_factor(2.0)
    .with_max_times(7);
