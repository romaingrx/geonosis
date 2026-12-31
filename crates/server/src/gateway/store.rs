use kernel::ids::RunId;
use sqlx::PgExecutor;

use crate::keys::Key as _;

/// The only model that a run may call.
pub(super) struct Model {
    pub(super) provider: String,
    pub(super) name: String,
}

/// None unless this run has an agent, has not ended, is in time, and its person still sees
/// the product.
pub(super) async fn model(db: impl PgExecutor<'_>, run: RunId) -> sqlx::Result<Option<Model>> {
    sqlx::query_as!(
        Model,
        r#"select provider as "provider!", model_asked as "name!" from run
        where id = $1 and status <> 'ended' and expires_at > now()
            and role_in(person_id, product) is not null
            and provider is not null and model_asked is not null"#,
        run.uuid(),
    )
    .fetch_optional(db)
    .await
}
