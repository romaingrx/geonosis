use api::{
    errors::{ErrorBody, ErrorCode},
    feed::Setback,
    goals::{Goal, GoalText},
    issues::{Issue, IssueState},
    pages::Page,
};
use axum::http::StatusCode;
use kernel::{actors::Caller, products::ProductName};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use server::{
    goals::{Goals, Words},
    history::Subject as _,
    issues::IssueFact,
    numbers::IssueNumber,
};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{ada, enroll, get, json_post, key, people_app, post, send},
    work::{goal_text, service},
};

async fn create<T: DeserializeOwned>(pool: &PgPool, title: &str) -> (StatusCode, T) {
    let body = json!({"product": "poggle", "title": title});
    post(pool, "/api/issues", &body).await
}

async fn count(pool: &PgPool) -> i64 {
    sqlx::query_scalar("select count(*) from issue")
        .fetch_one(pool)
        .await
        .unwrap()
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn an_issue_and_an_error_have_these_names(pool: PgPool) {
    let (_, issue): (_, Value) = create(&pool, "Fold constants").await;
    assert_eq!(
        issue,
        json!({
            "number": 1,
            "product": "poggle",
            "title": "Fold constants",
            "state": "plan",
            "owner": "ada",
            "goal": null,
        })
    );
    let (_, error): (_, Value) = get(&pool, "/api/issues/2").await;
    assert_eq!(
        error,
        json!({"code": "issue_not_found", "message": "issue 2 does not exist"})
    );
}

#[sqlx::test]
async fn a_created_issue_can_be_read_again(pool: PgPool) {
    let (status, created): (_, Issue) = create(&pool, " Fold constants ").await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created.title, "Fold constants");
    assert_eq!(created.state, IssueState::Plan);
    assert_eq!(created.product.0, "poggle");
    assert_eq!(created.owner, "ada");

    let (found_status, found): (_, Issue) =
        get(&pool, &format!("/api/issues/{}", created.number)).await;
    assert_eq!(found_status, StatusCode::OK);
    assert_eq!(found, created);
}

#[sqlx::test]
async fn an_issue_opens_with_a_goal_of_its_product(pool: PgPool) {
    let words = Words::parse(goal_text()).unwrap();
    let goals: Goals = service(&pool, Caller::Web(ada(&pool).await));
    let product = |name: &str| ProductName::parse(name).unwrap();
    let ours = goals.create(&product("poggle"), &words).await.unwrap();
    let theirs = goals.create(&product("shop"), &words).await.unwrap();
    let body = |goal: i32| json!({"product": "poggle", "title": "Fold", "goal": goal});

    for unknown in [theirs.number.get(), 99] {
        let (status, error): (_, Value) = post(&pool, "/api/issues", &body(unknown)).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        let message = format!("goal {unknown} does not exist in this product");
        assert_eq!(error, json!({"code": "goal_not_found", "message": message}));
    }
    assert_eq!(count(&pool).await, 0);

    let goal = ours.number.get();
    let (status, issue): (_, Issue) = post(&pool, "/api/issues", &body(goal)).await;
    assert_eq!((status, issue.goal), (StatusCode::CREATED, Some(goal)));
}

fn with_goal(change: impl FnOnce(&mut GoalText)) -> Value {
    let mut goal = goal_text();
    change(&mut goal);
    json!({"product": "poggle", "goal": goal})
}

async fn count_goals(pool: &PgPool) -> i64 {
    sqlx::query_scalar("select count(*) from goal")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn a_goal_and_its_first_issue_are_saved_together(pool: PgPool) {
    let body = with_goal(|goal| goal.outcome = "Constants\nare folded".to_owned());
    let (status, issue): (_, Issue) = post(&pool, "/api/issues/with-goal", &body).await;
    assert_eq!((status, issue.goal), (StatusCode::CREATED, Some(1)));
    assert_eq!(issue.title, "Constants are folded");
    assert_eq!(issue.state, IssueState::Plan);

    let (_, found): (_, Issue) = get(&pool, &format!("/api/issues/{}", issue.number)).await;
    assert_eq!(found, issue);
    let (_, goal): (_, Goal) = get(&pool, "/api/goals/1").await;
    assert_eq!(json!(goal.text), body["goal"]);
    assert_eq!(
        (goal.owner, issue.owner),
        ("ada".to_owned(), "ada".to_owned())
    );

    let facts: Vec<String> =
        sqlx::query_scalar("select type from event where type like '%.created' order by type")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(facts, ["goal.created", "issue.created"]);
}

#[sqlx::test]
async fn a_goal_that_is_refused_opens_no_issue(pool: PgPool) {
    for body in [
        with_goal(|goal| goal.outcome = " ".to_owned()),
        with_goal(|goal| goal.criteria[0].revision = 2),
    ] {
        let (status, error): (_, ErrorBody) = post(&pool, "/api/issues/with-goal", &body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidRequest);
    }
    assert_eq!((count_goals(&pool).await, count(&pool).await), (0, 0));
}

#[sqlx::test]
async fn a_goal_is_not_saved_when_its_first_issue_is_not(pool: PgPool) {
    ada(&pool).await;
    sqlx::query("alter table issue add constraint never check (false)")
        .execute(&pool)
        .await
        .unwrap();
    let body = with_goal(|_| {});
    let (status, _): (_, ErrorBody) = post(&pool, "/api/issues/with-goal", &body).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(count_goals(&pool).await, 0);
}

#[sqlx::test]
async fn a_person_without_a_role_opens_no_goal_with_an_issue(pool: PgPool) {
    let bob = enroll(&pool, "bob").await;
    let app = people_app(pool.clone(), bob);
    let request = json_post("/api/issues/with-goal", &with_goal(|_| {}));
    let (refused, _): (_, ErrorBody) = send(app, request).await;
    assert_eq!(refused, StatusCode::FORBIDDEN);
    assert_eq!((count_goals(&pool).await, count(&pool).await), (0, 0));
}

#[sqlx::test]
async fn a_list_shows_each_issue_once_from_new_to_old(pool: PgPool) {
    for title in ["First", "Second", "Third"] {
        let (status, _): (_, Issue) = create(&pool, title).await;
        assert_eq!(status, StatusCode::CREATED);
    }
    let titles = |page: &Page<Issue>| -> Vec<String> {
        page.items.iter().map(|issue| issue.title.clone()).collect()
    };
    let (_, first): (_, Page<Issue>) = get(&pool, "/api/issues?limit=2").await;
    assert_eq!(titles(&first), ["Third", "Second"]);

    let cursor = first.next.unwrap();
    let path = format!("/api/issues?limit=2&cursor={cursor}");
    let (_, second): (_, Page<Issue>) = get(&pool, &path).await;
    assert_eq!(titles(&second), ["First"]);
    assert_eq!(second.next, None);
}

/// An endpoint reads its filters with a second `Query`.
#[sqlx::test]
async fn a_page_leaves_other_fields_to_the_filters(pool: PgPool) {
    let (_, created): (_, Issue) = create(&pool, "Fold constants").await;
    let (status, page): (_, Page<Issue>) = get(&pool, "/api/issues?limit=1&filter=any").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(page.items, [created]);
}

#[sqlx::test]
async fn a_full_last_page_has_no_next(pool: PgPool) {
    let (_, _): (_, Issue) = create(&pool, "Only").await;
    let (_, page): (_, Page<Issue>) = get(&pool, "/api/issues?limit=1").await;
    assert_eq!((page.items.len(), page.next), (1, None));
}

#[sqlx::test]
async fn a_wrong_page_is_an_invalid_request(pool: PgPool) {
    for query in ["limit=0", "limit=101", "cursor=x"] {
        let (status, error): (_, ErrorBody) = get(&pool, &format!("/api/issues?{query}")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{query}");
        assert_eq!(error.code, ErrorCode::InvalidRequest);
    }
}

#[sqlx::test]
async fn a_new_issue_is_in_the_history_with_the_person_who_made_it(pool: PgPool) {
    let (_, issue): (_, Issue) = create(&pool, "Fold constants").await;
    let saved: (String, String, String, Uuid) = sqlx::query_as(
        "select type, subject, actor_kind::text, actor_id from event
            where product is not null",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let person = key(ada(&pool).await);
    assert_eq!(
        saved,
        (
            "issue.created".to_owned(),
            format!("issue/{}", issue.number),
            "person".to_owned(),
            person
        )
    );
}

#[sqlx::test]
async fn an_issue_is_not_saved_when_its_history_is_not(pool: PgPool) {
    ada(&pool).await;
    sqlx::query("alter table event rename to another")
        .execute(&pool)
        .await
        .unwrap();
    let (status, _): (_, ErrorBody) = create(&pool, "Fold constants").await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn every_state_can_be_read(pool: PgPool) {
    let owner = key(ada(&pool).await);
    for (name, state) in [
        ("plan", IssueState::Plan),
        ("build", IssueState::Build),
        ("prove", IssueState::Prove),
        ("ship", IssueState::Ship),
        ("closed", IssueState::Closed),
    ] {
        let number: i32 = sqlx::query_scalar(
            r#"with described as (
                insert into document (kind, product) values ('description', 'poggle') returning id
            ), written as (
                insert into document_version (document_id, number, content, saved_by)
                select id, 1, '{"text": ""}', $1 from described
            )
            insert into issue (id, product, title, owner_id, state, covers, repos)
            select id, 'poggle', 'Any', $1, $2::text::issue_state, '[{}]', '{poggle}'
            from described returning number"#,
        )
        .bind(owner)
        .bind(name)
        .fetch_one(&pool)
        .await
        .unwrap();
        let (_, issue): (_, Issue) = get(&pool, &format!("/api/issues/{number}")).await;
        assert_eq!(issue.state, state);
    }
}

#[sqlx::test]
async fn an_unknown_issue_is_not_found(pool: PgPool) {
    let (status, error): (_, ErrorBody) = get(&pool, "/api/issues/1").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(error.code, ErrorCode::IssueNotFound);
}

#[sqlx::test]
async fn a_number_that_is_not_one_is_an_invalid_request(pool: PgPool) {
    for number in ["one", "99999999999"] {
        let (status, error): (_, ErrorBody) = get(&pool, &format!("/api/issues/{number}")).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidRequest);
    }
}

#[sqlx::test]
async fn a_wrong_path_or_method_gets_an_error_body(pool: PgPool) {
    let (path_status, unknown): (_, ErrorBody) = get(&pool, "/api/nothing").await;
    assert_eq!(path_status, StatusCode::NOT_FOUND);
    assert_eq!(unknown.code, ErrorCode::UnknownPath);

    let (method_status, refused): (_, ErrorBody) = post(&pool, "/api/issues/1", &Value::Null).await;
    assert_eq!(method_status, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(refused.code, ErrorCode::MethodNotAllowed);
}

#[sqlx::test]
async fn an_invalid_title_creates_nothing(pool: PgPool) {
    for title in ["  ", "a\u{200B}b", &"a".repeat(201)] {
        let (status, error): (_, ErrorBody) = create(&pool, title).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidTitle);
    }
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn a_text_with_the_character_that_postgres_refuses_creates_nothing(pool: PgPool) {
    for (saved, backslashes) in [(0, ""), (1, r"\"), (2, r"\\"), (3, r"\\\")] {
        let random = Uuid::new_v4();
        let place = usize::from(random.as_bytes()[0] % 37);
        let around = |middle: &str| {
            let mut text = random.to_string();
            text.insert_str(place, middle);
            text
        };
        let title = around(&format!("{backslashes}\0"));
        let (status, error): (_, ErrorBody) = create(&pool, &title).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{title:?}");
        assert_eq!(error.code, ErrorCode::InvalidRequest, "{title:?}");
        assert_eq!(count(&pool).await, saved);

        let mut text = goal_text();
        text.criteria[0].check = title;
        let goal = json!({"product": "poggle", "text": text});
        let (_, nested): (_, ErrorBody) = post(&pool, "/api/goals", &goal).await;
        assert_eq!(nested.message, error.message);

        let about_it = around(&format!(r"{backslashes}\u0000"));
        let (created, issue): (_, Issue) = create(&pool, &about_it).await;
        assert_eq!(created, StatusCode::CREATED, "{about_it:?}");
        assert_eq!(issue.title, about_it);
    }
}

#[sqlx::test]
async fn an_invalid_product_creates_nothing(pool: PgPool) {
    let body = json!({"product": "../poggle", "title": "Fold constants"});
    let (status, error): (_, ErrorBody) = post(&pool, "/api/issues", &body).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.code, ErrorCode::InvalidProduct);
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn a_body_with_an_unknown_field_creates_nothing(pool: PgPool) {
    let body = json!({"product": "poggle", "title": "Fold constants", "state": "closed"});
    let (status, error): (_, ErrorBody) = post(&pool, "/api/issues", &body).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(error.code, ErrorCode::InvalidRequest);
    assert_eq!(count(&pool).await, 0);
}

#[sqlx::test]
async fn a_database_failure_does_not_reach_the_caller(pool: PgPool) {
    sqlx::query("alter table issue rename to another")
        .execute(&pool)
        .await
        .unwrap();
    let (status, error): (_, ErrorBody) = get(&pool, "/api/issues/1").await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(error.code, ErrorCode::Internal);
    assert_eq!(error.message, "the server failed");
}

#[sqlx::test]
async fn a_person_with_a_new_login_keeps_their_issues_and_history(pool: PgPool) {
    let person = ada(&pool).await;
    let (status, _): (_, Issue) = create(&pool, "Fold constants").await;
    assert_eq!(status, StatusCode::CREATED);
    sqlx::query("update person set login = 'countess' where id = $1")
        .bind(key(person))
        .execute(&pool)
        .await
        .unwrap();
    let countess = enroll(&pool, "countess").await;
    assert_eq!(countess, person);
    let theirs: i64 = sqlx::query_scalar(
        "select count(*) from issue join event on actor_id = owner_id where owner_id = $1",
    )
    .bind(key(countess))
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(theirs, 1);
}

/// A new kind does not compile before it is here.
const fn has_words(because: &Setback) -> bool {
    match because {
        Setback::Build { .. }
        | Setback::Review { .. }
        | Setback::RequiredChecks { .. }
        | Setback::Map { .. }
        | Setback::Refused { .. } => true,
        Setback::HiddenChecks | Setback::LiveCheck | Setback::Conflict | Setback::SameMap => false,
    }
}

#[test]
fn an_agent_reads_about_every_setback_and_no_words_of_a_hidden_check() {
    let run = Uuid::nil();
    for because in [
        Setback::Build { run },
        Setback::Review { run },
        Setback::RequiredChecks { run },
        Setback::Map { run },
        Setback::HiddenChecks,
        Setback::LiveCheck,
        Setback::Conflict,
        Setback::SameMap,
        Setback::Refused {
            version: "1".to_owned(),
        },
    ] {
        let has_words = has_words(&because);
        let told = IssueNumber::told(&IssueFact::SetBack { because }).unwrap();
        assert_eq!(told.quote.is_some(), has_words, "{told:?}");
    }
}
