//! The time of the kernel, as Postgres stores it.

use kernel::runs::Moment;
use sqlx::error::BoxDynError;
use time::OffsetDateTime;

pub(crate) fn moment(time: OffsetDateTime) -> Result<Moment, BoxDynError> {
    Ok(Moment(u64::try_from(time.unix_timestamp())?))
}

pub(crate) fn timestamp(moment: Moment) -> sqlx::Result<OffsetDateTime> {
    i64::try_from(moment.0)
        .map_err(BoxDynError::from)
        .and_then(|seconds| Ok(OffsetDateTime::from_unix_timestamp(seconds)?))
        .map_err(sqlx::Error::Encode)
}
