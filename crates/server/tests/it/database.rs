use server::database;
use sqlx::{ConnectOptions as _, PgPool};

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
