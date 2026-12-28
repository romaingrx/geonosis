use kernel::ids::RunId;
use sqlx::PgExecutor;

use crate::keys::Key as _;

/// Whether this run has not ended and is in time. Only a run in a pod gets a token.
pub(super) async fn is_at_work(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"select exists(
            select from run
            where id = $1 and status <> 'ended' and expires_at > now()
        ) as "is_at_work!""#,
        run.uuid(),
    )
    .fetch_one(db)
    .await
}
