use serde_json::json;
use server::people::{self, Login};
use sqlx::PgPool;

use crate::{
    client::{ada, key},
    history::facts,
};

#[sqlx::test]
async fn a_person_and_their_rights_are_in_the_history_once(pool: PgPool) {
    // The server does this at each start.
    let person = ada(&pool).await;
    ada(&pool).await;
    let subject = format!("person/{}", key(person));
    assert_eq!(
        facts(&pool, &subject).await,
        [
            ("person.added".to_owned(), json!(null)),
            (
                "person.promoted".to_owned(),
                json!({"is_admin": {"from": false, "to": true}})
            ),
        ]
    );
}

#[sqlx::test]
async fn a_person_is_not_saved_when_their_history_is_not(pool: PgPool) {
    let login = Login::parse("bob").unwrap();
    let bob = people::enroll(&pool, &login).await.unwrap();
    sqlx::query("alter table event rename to another")
        .execute(&pool)
        .await
        .unwrap();
    people::make_admin(&pool, bob).await.unwrap_err();
    let eve = Login::parse("eve").unwrap();
    people::enroll(&pool, &eve).await.unwrap_err();
    let saved: Vec<(String, bool)> = sqlx::query_as("select login, is_admin from person")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(saved, [("bob".to_owned(), false)]);
}
