use serde_json::json;
use server::people::{self, EnrollError, Login};
use sqlx::PgPool;

use crate::{
    client::{ada, enroll, key, on_github},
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
async fn only_the_newest_person_of_the_settings_is_an_admin(pool: PgPool) {
    let before = ada(&pool).await;
    let now = enroll(&pool, "bob").await;
    // The server does this at each start.
    for _ in 0..2 {
        people::make_only_admin(&pool, now).await.unwrap();
    }
    let admins: Vec<String> = sqlx::query_scalar("select login from person where is_admin")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(admins, ["bob"]);
    let history = facts(&pool, &format!("person/{}", key(before))).await;
    let change = json!({"is_admin": {"from": true, "to": false}});
    let demoted = history.iter().filter(|(kind, _)| kind == "person.demoted");
    assert_eq!(
        demoted.collect::<Vec<_>>(),
        [&("person.demoted".to_owned(), change)]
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
    people::make_only_admin(&pool, bob).await.unwrap_err();
    let eve = Login::parse("eve").unwrap();
    people::enroll(&pool, &eve).await.unwrap_err();
    let saved: Vec<(String, bool)> = sqlx::query_as("select login, is_admin from person")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(saved, [("bob".to_owned(), false)]);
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
    let shown: String = sqlx::query_scalar("select name from actor where id = $1")
        .bind(key(ada))
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(shown, "lovelace");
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
    assert!(matches!(second, Err(EnrollError::OtherAccount(login)) if login == "ada"));
}

#[sqlx::test]
async fn a_changed_login_of_another_person_is_named(pool: PgPool) {
    let ada = Login::parse("ada").unwrap();
    let linked = people::enroll_account(&pool, &ada, &on_github("7")).await;
    linked.unwrap();
    enroll(&pool, "lovelace").await;
    let lovelace = Login::parse("lovelace").unwrap();
    let taken = people::enroll_account(&pool, &lovelace, &on_github("7")).await;
    assert!(matches!(taken, Err(EnrollError::LoginTaken(login)) if login == "lovelace"));
}
