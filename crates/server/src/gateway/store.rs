use kernel::ids::RunId;
use sqlx::PgExecutor;

use crate::keys::Key as _;

/// Whether this run has not ended, is in time, and its person still sees the product. Only a run in a pod gets a token.
pub(super) async fn is_at_work(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<bool> {
    sqlx::query_scalar!(
        r#"select exists(
            select from run
            where id = $1 and status <> 'ended' and expires_at > now()
                and level_on(person_id, product) is not null
        ) as "is_at_work!""#,
        run.uuid(),
    )
    .fetch_one(db)
    .await
}
