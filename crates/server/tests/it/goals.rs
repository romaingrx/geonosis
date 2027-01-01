use api::{
    errors::{ErrorBody, ErrorCode},
    goals::{Criterion, Goal, GoalText},
};
use axum::http::StatusCode;
use kernel::{actors::Caller, issues::IssueState, steps::Step};
use serde_json::{Value, json};
use server::{
    documents::{SaveError, VersionNumber},
    goals::{Goals, InvalidRevision, InvalidWords, Words},
};
use sqlx::{PgPool, types::Uuid};

use crate::{
    client::{enroll, get, get_as, json_post, people_app, post, send},
    work::{Work, criterion, goal_text, service},
};

fn with(change: impl FnOnce(&mut GoalText)) -> Words {
    let mut text = goal_text();
    change(&mut text);
    Words::parse(text).unwrap()
}

async fn edit(
    work: &Work,
    caller: Caller,
    read: i32,
    words: Words,
) -> Result<VersionNumber, SaveError<InvalidRevision>> {
    let read = VersionNumber::new(read);
    work.save_goal(caller, read, &words).await
}

#[sqlx::test]
async fn an_agent_cannot_change_the_words_that_were_approved(pool: PgPool) {
    let work = Work::new(pool).await;
    let new = |revision| {
        with(|text| {
            text.criteria = vec![criterion(revision, "It does nothing")];
        })
    };
    let agent = Caller::Geo(work.ada);
    let theirs: Goals = service(&work.pool, agent);
    theirs
        .create(&work.product.name, &with(|_| ()))
        .await
        .unwrap();
    let reworded = edit(&work, agent, 1, new(1)).await;
    assert!(matches!(
        reworded,
        Err(SaveError::Refused(InvalidRevision::Reworded(_)))
    ));
    let person = edit(&work, Caller::Web(work.ada), 1, new(1)).await;
    assert_eq!(person.unwrap(), VersionNumber::new(2));
    edit(&work, agent, 2, new(3)).await.unwrap();
    let older = edit(&work, Caller::Web(work.ada), 3, new(1)).await;
    assert!(matches!(
        older,
        Err(SaveError::Refused(InvalidRevision::Wrong(_)))
    ));
}

#[sqlx::test]
async fn a_criterion_that_was_gone_comes_back_with_a_new_meaning(pool: PgPool) {
    let work = Work::new(pool).await;
    let agent = Caller::Geo(work.ada);
    let other = Criterion {
        id: "prints".to_owned(),
        ..criterion(2, "It prints")
    };
    let without = with(|text| text.criteria = vec![other]);
    edit(&work, agent, 1, without).await.unwrap();
    let back = |revision| {
        with(|text| {
            text.criteria = vec![criterion(revision, "It does nothing")];
        })
    };
    let approved = edit(&work, agent, 2, back(1)).await;
    assert!(matches!(
        approved,
        Err(SaveError::Refused(InvalidRevision::Wrong(_)))
    ));
    edit(&work, agent, 2, back(3)).await.unwrap();
}

#[sqlx::test]
async fn a_new_meaning_sends_the_issue_back_to_plan(pool: PgPool) {
    let mut work = Work::new(pool).await;
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;
    let new = with(|text| text.criteria = vec![criterion(2, "It folds all")]);
    edit(&work, Caller::Web(work.ada), 1, new).await.unwrap();
    let step = work.step().await;
    assert!(
        matches!(
            step,
            Step::Back {
                to: IssueState::Plan,
                ..
            }
        ),
        "{step:?}"
    );
}

#[sqlx::test]
async fn a_revision_counts_from_one(pool: PgPool) {
    let work = Work::new(pool).await;
    let zero = with(|text| text.criteria = vec![criterion(0, "It folds")]);
    let result = edit(&work, Caller::Web(work.ada), 1, zero).await;
    assert!(matches!(
        result,
        Err(SaveError::Refused(InvalidRevision::Wrong(_)))
    ));
}

#[test]
fn a_goal_that_is_not_whole_is_refused() {
    let refused = |change: fn(&mut GoalText)| {
        let mut text = goal_text();
        change(&mut text);
        Words::parse(text).unwrap_err()
    };
    let blank = refused(|text| " ".clone_into(&mut text.outcome));
    assert_eq!(blank, InvalidWords::Incomplete);
    let nothing = refused(|text| text.criteria.clear());
    assert_eq!(nothing, InvalidWords::Incomplete);
    let twice = refused(|text| text.criteria.push(criterion(1, "It folds")));
    assert_eq!(twice, InvalidWords::Repeated("folds".to_owned()));
}

#[test]
fn a_goal_with_hidden_text_is_refused() {
    type Field = fn(&mut GoalText) -> &mut String;
    let fields: [(&str, Field); 6] = [
        ("the outcome", |text| &mut text.outcome),
        ("the reason", |text| &mut text.why),
        ("the interface", |text| &mut text.interface),
        ("the id of a criterion", |text| &mut text.criteria[0].id),
        ("the text of a criterion", |text| &mut text.criteria[0].text),
        ("the check of a criterion", |text| {
            &mut text.criteria[0].check
        }),
    ];
    for (name, field) in fields {
        for hidden in ['\0', '\r', '\u{1B}', '\u{200B}', '\u{202E}', '\u{E0041}'] {
            let random = Uuid::new_v4();
            let mut words = random.to_string();
            words.insert(usize::from(random.as_bytes()[0] % 37), hidden);
            for hiding in [words, hidden.to_string()] {
                let mut text = goal_text();
                field(&mut text).clone_from(&hiding);
                let refused = Words::parse(text);
                assert_eq!(refused, Err(InvalidWords::Hidden(name)), "{hiding:?}");
            }
        }
        for visible in [
            "👩\u{200D}💻 and ❤\u{FE0F}",
            "می\u{200C}خواهم, שלום \u{200E}1",
            "fn main() {\n\tfold();\n}\n",
        ] {
            with(|text| visible.clone_into(field(text)));
        }
    }
}

fn new_goal() -> Value {
    json!({"product": "poggle", "text": goal_text()})
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_new_goal_can_be_read_again(pool: PgPool) {
    let (status, created): (_, Value) = post(&pool, "/api/goals", &new_goal()).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        created,
        json!({
            "number": 1,
            "product": "poggle",
            "owner": "ada",
            "edit": 1,
            "version": r#"["Constants are folded","poggle build",[["folds",1]]]"#,
            "document": created["document"],
            "approved": [],
            "text": {
                "outcome": "Constants are folded",
                "why": "Speed",
                "horizon": "now",
                "interface": "poggle build",
                "criteria": [
                    {"id": "folds", "revision": 1, "text": "It folds", "check": "Run it"},
                ],
            },
        })
    );
    let (read, found): (_, Value) = get(&pool, "/api/goals/1").await;
    assert_eq!((read, found), (StatusCode::OK, created));
}

#[sqlx::test]
async fn a_goal_that_is_not_whole_is_not_saved(pool: PgPool) {
    let mut blank = new_goal();
    blank["text"]["outcome"] = json!(" ");
    let mut newer = new_goal();
    newer["text"]["criteria"][0]["revision"] = json!(2);
    let mut unseen = new_goal();
    unseen["text"]["interface"] = json!("poggle\u{200B}build");
    let mut unsavable = new_goal();
    unsavable["text"]["why"] = json!("Speed\0");
    for body in [blank, newer, unseen, unsavable] {
        let (status, error): (_, ErrorBody) = post(&pool, "/api/goals", &body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(error.code, ErrorCode::InvalidRequest);
    }
    assert_eq!(versions(&pool).await, 0);
}

#[sqlx::test]
async fn a_product_without_a_role_shows_no_goal_and_takes_none(pool: PgPool) {
    let (_, _): (_, Value) = post(&pool, "/api/goals", &new_goal()).await;
    let bob = enroll(&pool, "bob").await;
    let (status, hidden): (_, ErrorBody) = get_as(&pool, bob, "/api/goals/1").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_, unknown): (_, ErrorBody) = get_as(&pool, bob, "/api/goals/9").await;
    assert_eq!(hidden.code, ErrorCode::GoalNotFound);
    assert_eq!(hidden.message.replace('1', "9"), unknown.message);

    let app = people_app(pool.clone(), bob);
    let (refused, _): (_, ErrorBody) = send(app, json_post("/api/goals", &new_goal())).await;
    assert_eq!(refused, StatusCode::FORBIDDEN);
    assert_eq!(versions(&pool).await, 1);
}

async fn versions(pool: &PgPool) -> i64 {
    sqlx::query_scalar("select count(*) from document_version")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn a_goal_names_the_edits_that_its_owner_approved(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let path = format!("/api/goals/{}", work.goal);
    let approved = async || {
        let (_, goal): (_, Goal) = get(&pool, &path).await;
        let edits: Vec<_> = goal.approved.iter().map(|one| one.edit).collect();
        let is_approved = goal.approved.iter().any(|one| one.version == goal.version);
        (edits, is_approved)
    };
    assert_eq!(approved().await, (vec![], false));
    work.approve_goal().await;
    assert_eq!(approved().await, (vec![1], true));

    let ada = Caller::Web(work.ada);
    let reason = with(|text| "Size".clone_into(&mut text.why));
    edit(&work, ada, 1, reason).await.unwrap();
    assert_eq!(approved().await, (vec![2, 1], true));
    for (read, change) in [
        (2, with(|text| "Sums".clone_into(&mut text.outcome))),
        (3, with(|text| "fold()".clone_into(&mut text.interface))),
        (4, with(|text| text.criteria = vec![criterion(5, "Sums")])),
    ] {
        edit(&work, ada, read, change).await.unwrap();
        assert_eq!(approved().await, (vec![2, 1], false));
    }
}
