use serde_json::json;
use server::people::{self, Account, EnrollError, Login, System};
use sqlx::PgPool;

use crate::{
    client::{ada, enroll, key},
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

fn on_github(id: &str) -> Account {
    Account {
        system: System::Github,
        id: id.to_owned(),
    }
}

#[sqlx::test]
async fn a_person_who_changes_their_login_stays_the_same_person(pool: PgPool) {
    let account = on_github("7");
    let mut found = Vec::new();
    for login in ["ada", "ada", "lovelace", "lovelace"] {
        let login = Login::parse(login).unwrap();
        let person = people::enroll_account(&pool, &login, &account).await;
        found.push(person.unwrap());
    }
    let ada = found[0];
    assert_eq!(found, [ada; 4]);
    let lovelace = Login::parse("lovelace").unwrap();
    assert_eq!(people::find(&pool, &lovelace).await.unwrap(), Some(ada));
    assert_eq!(
        facts(&pool, &format!("person/{}", key(ada))).await,
        [
            ("person.added".to_owned(), json!(null)),
            ("person.linked".to_owned(), json!({"system": "github"})),
            ("person.renamed".to_owned(), json!(null)),
        ]
    );
}

#[sqlx::test]
async fn a_person_has_one_account_in_each_system(pool: PgPool) {
    let ada = Login::parse("ada").unwrap();
    let person = people::enroll(&pool, &ada).await.unwrap();
    let linked = people::enroll_account(&pool, &ada, &on_github("7")).await;
    assert_eq!(linked.unwrap(), person);
    let second = people::enroll_account(&pool, &ada, &on_github("8")).await;
    assert!(matches!(second, Err(EnrollError::OtherAccount)));
}

#[sqlx::test]
async fn postgres_keeps_an_account_with_one_person(pool: PgPool) {
    let ada = Login::parse("ada").unwrap();
    let ada = people::enroll_account(&pool, &ada, &on_github("7")).await;
    let ada = ada.unwrap();
    let bob = enroll(&pool, "bob").await;
    for (person, id, rule) in [
        (bob, "7", "account_pkey"),
        (ada, "8", "one_account_in_each_system"),
    ] {
        let sql = "insert into account (system, id, person_id) values ('github', $1, $2)";
        let refused = sqlx::query(sql).bind(id).bind(key(person));
        let error = refused.execute(&pool).await.unwrap_err();
        let error = error.into_database_error().unwrap();
        assert_eq!(error.constraint(), Some(rule));
    }
}
