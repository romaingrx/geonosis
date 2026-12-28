use server::database::{self, OpenError};
use sqlx::{ConnectOptions as _, PgPool, migrate::MigrateError};
use tokio::{
    net::TcpListener,
    time::{Duration, Instant, pause, resume, timeout},
};

#[sqlx::test(migrations = false)]
async fn opening_twice_migrates_once_and_limits_each_statement(empty: PgPool) {
    let url = empty.connect_options().to_url_lossy();

    database::open(url.as_str()).await.unwrap().close().await;
    let pool = database::open(url.as_str()).await.unwrap();

    let limit: String = sqlx::query_scalar("show statement_timeout")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(limit, "5s");
    pool.close().await;
}

#[tokio::test(start_paused = true)]
async fn opening_a_database_that_never_answers_fails() {
    let silent = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("postgres://{}/geonosis", silent.local_addr().unwrap());
    let result = timeout(Duration::from_mins(1), database::open(&url)).await;
    assert_eq!(
        result.unwrap().unwrap_err().to_string(),
        "cannot open the database: it did not answer in time"
    );
}

#[sqlx::test(migrations = false)]
async fn waiting_for_a_connection_has_a_limit(empty: PgPool) {
    let url = empty.connect_options().to_url_lossy();
    let pool = database::open(url.as_str()).await.unwrap();
    let mut held = Vec::new();
    for _ in 0..pool.options().get_max_connections() {
        held.push(pool.acquire().await.unwrap());
    }

    pause();
    let start = Instant::now();
    let result = pool.acquire().await;
    assert!(matches!(result, Err(sqlx::Error::PoolTimedOut)));
    assert_eq!(start.elapsed().as_secs(), 5);
    resume();

    drop(held);
    pool.close().await;
}

async fn change_history(empty: &PgPool, sql: &'static str) -> Result<PgPool, OpenError> {
    let url = empty.connect_options().to_url_lossy();
    database::open(url.as_str()).await.unwrap().close().await;
    sqlx::raw_sql(sql).execute(empty).await.unwrap();
    database::open(url.as_str()).await
}

#[sqlx::test(migrations = false)]
async fn the_version_before_a_rolled_back_update_opens_the_database(empty: PgPool) {
    let pool = change_history(
        &empty,
        "insert into _sqlx_migrations (version, description, success, checksum, execution_time)
        values (9999, 'from a newer version', true, '', 0)",
    )
    .await
    .unwrap();
    pool.close().await;
}

#[sqlx::test(migrations = false)]
async fn a_migration_that_was_renumbered_after_it_ran_is_refused(empty: PgPool) {
    let result = change_history(
        &empty,
        "update _sqlx_migrations set version = 0 where version = 1",
    )
    .await;
    assert!(matches!(
        result,
        Err(OpenError::Migrate(MigrateError::VersionMissing(0)))
    ));
}

#[sqlx::test(migrations = false)]
async fn a_newer_database_that_lacks_a_known_migration_is_refused(empty: PgPool) {
    let result = change_history(
        &empty,
        "update _sqlx_migrations set version = 9999 where version = 1",
    )
    .await;
    assert!(matches!(
        result,
        Err(OpenError::Migrate(MigrateError::VersionMissing(9999)))
    ));
}

#[sqlx::test(migrations = false)]
async fn a_migration_that_was_edited_after_it_ran_is_refused(empty: PgPool) {
    let result = change_history(&empty, "update _sqlx_migrations set checksum = ''").await;
    assert!(matches!(
        result,
        Err(OpenError::Migrate(MigrateError::VersionMismatch(1)))
    ));
}

#[sqlx::test(migrations = false)]
async fn an_unknown_migration_before_a_known_one_is_refused(empty: PgPool) {
    let result = change_history(
        &empty,
        "insert into _sqlx_migrations (version, description, success, checksum, execution_time)
        values (0, 'from another branch', true, '', 0)",
    )
    .await;
    assert!(matches!(
        result,
        Err(OpenError::Migrate(MigrateError::VersionMissing(0)))
    ));
}

#[sqlx::test(migrations = false)]
async fn servers_that_start_at_the_same_time_all_open_the_database(empty: PgPool) {
    let url = empty.connect_options().to_url_lossy();
    let (first, second, third) = tokio::join!(
        database::open(url.as_str()),
        database::open(url.as_str()),
        database::open(url.as_str()),
    );
    for pool in [first, second, third] {
        pool.unwrap().close().await;
    }
}
