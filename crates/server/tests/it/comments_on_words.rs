//! Comments on words of a document: the description of an issue, and a goal.

use api::{
    comments::{Comment, Comments},
    errors::{ErrorBody, ErrorCode},
    goals::GoalText,
    runs::{CheckResult, RunResult, Verdict},
};
use axum::http::StatusCode;
use kernel::{ids::DocumentId, runs::Job};
use serde_json::{Value, json};
use server::documents::VersionNumber;
use sqlx::{PgPool, types::Uuid};

use crate::{
    assignment::{is_build, is_check, is_plan, is_review, is_writing},
    client::{enroll, get, get_as, member, post, post_as},
    comments::{about, comments, history, read_as, reopening, reply, replying, resolve, resolving},
    descriptions::describe_as,
    work::{Work, goal_text, handed_in},
};

fn path(document: DocumentId) -> String {
    let id = Uuid::from_u128(document.get());
    format!("/api/documents/{id}/comments")
}

fn saying(version: i32, field: &str, exact: &str, text: &str) -> Value {
    let quote = json!({"exact": exact, "prefix": "", "suffix": ""});
    json!({"version": version, "field": field, "quote": quote, "text": text})
}

async fn comment(work: &Work, document: DocumentId, body: &Value) -> Comment {
    let (status, comment) = post(&work.pool, &path(document), body).await;
    assert_eq!(status, StatusCode::CREATED);
    comment
}

async fn of_document(work: &Work, document: DocumentId) -> Vec<Comment> {
    let (status, comments): (_, Comments) = get(&work.pool, &path(document)).await;
    assert_eq!(status, StatusCode::OK);
    comments.items
}

async fn edit_why(work: &Work, why: &str) {
    let text = GoalText {
        why: why.to_owned(),
        ..goal_text()
    };
    work.edit_goal(VersionNumber::FIRST, text).await;
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_comment_on_words_has_these_names(pool: PgPool) {
    let work = Work::new(pool).await;
    describe_as(&work, "Fold sums", 2).await;
    let document = work.description().await;
    let quote = json!({"exact": "sums", "prefix": "Fold ", "suffix": ""});
    let body = json!({"version": 2, "field": "text", "quote": quote, "text": "All of them?"});
    let said = comment(&work, document, &body).await;
    let said = serde_json::to_value(said).unwrap();
    let id = Uuid::from_u128(document.get());
    let source = json!({"kind": "document", "document": id, "version": 2, "field": "text"});
    assert_eq!(
        said["about"],
        json!({"kind": "passage", "source": source, "quote": quote})
    );
    assert_eq!(said["words"], "sums");
    assert_eq!(said["by"], "ada");
}

#[sqlx::test]
async fn a_comment_stays_when_the_document_changes(pool: PgPool) {
    let work = Work::new(pool).await;
    describe_as(&work, "Fold sums", 2).await;
    let description = work.description().await;
    let on_sums = saying(2, "text", "sums", "All?");
    let said = comment(&work, description, &on_sums).await;
    describe_as(&work, "Nothing", 3).await;
    // Somebody saved another version while this person wrote.
    let late = comment(&work, description, &on_sums).await;
    assert_eq!(of_document(&work, description).await, [said, late]);

    let goal = work.document().await;
    let kept = comment(&work, goal, &saying(1, "why", "Speed", "Of what?")).await;
    edit_why(&work, "Size").await;
    assert_eq!(of_document(&work, goal).await, [kept]);
}

#[sqlx::test]
async fn a_comment_on_a_goal_reaches_each_issue_of_it(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let first = work.description().await;
    describe_as(&work, "Fold sums", 2).await;
    let of_the_issue = comment(&work, first, &saying(2, "text", "sums", "All?")).await;
    let goal = work.document().await;
    let of_the_goal = comment(&work, goal, &saying(1, "why", "Speed", "Of what?")).await;
    let all = [of_the_issue.clone(), of_the_goal.clone()];
    assert_eq!(comments(&work).await, all);

    work.issue = work.another_issue().await;
    let answer = reply(&work, bob, &of_the_goal, "The program", true).await;
    let [only] = &*comments(&work).await else {
        panic!("the second issue has the comment on the goal only")
    };
    assert_eq!(
        (only.id, &*only.replies),
        (of_the_goal.id, [answer].as_slice())
    );
    assert_eq!(only.resolved.as_ref().unwrap().by, "bob");
    let kinds: Vec<_> = history(&work).await;
    let kinds: Vec<_> = kinds
        .iter()
        .map(|event| event["change"]["kind"].clone())
        .collect();
    assert_eq!(
        kinds,
        // Somebody wrote it before there was this issue.
        [
            "commented",
            "created",
            "comment_replied",
            "comment_resolved"
        ]
    );
}

#[sqlx::test]
async fn only_words_that_a_document_can_have_are_saved(pool: PgPool) {
    let work = Work::new(pool).await;
    let (goal, description) = (work.document().await, work.description().await);
    for (document, body, wanted) in [
        // A reviewer would read what is said about the description.
        (
            description,
            saying(1, "why", "x", "x"),
            StatusCode::CONFLICT,
        ),
        (
            description,
            saying(1, "interface", "x", "x"),
            StatusCode::CONFLICT,
        ),
        (goal, saying(1, "text", "x", "x"), StatusCode::CONFLICT),
        (goal, saying(2, "why", "x", "x"), StatusCode::CONFLICT),
        (goal, saying(0, "why", "x", "x"), StatusCode::CONFLICT),
        (goal, saying(1, "why", " ", "x"), StatusCode::BAD_REQUEST),
        (goal, saying(1, "why", "x", " "), StatusCode::BAD_REQUEST),
        (
            DocumentId::new(7),
            saying(1, "why", "x", "x"),
            StatusCode::NOT_FOUND,
        ),
    ] {
        let (status, _): (_, ErrorBody) = post(&work.pool, &path(document), &body).await;
        assert_eq!(status, wanted, "{body}");
    }
    // Words of a document belong to the document, so an issue takes none.
    let said = comment(&work, goal, &saying(1, "why", "Speed", "Of what?")).await;
    let to_the_issue = format!("/api/issues/{}/comments", work.issue);
    let body = json!({"about": said.about, "text": "Of what?"});
    let (status, error): (_, ErrorBody) = post(&work.pool, &to_the_issue, &body).await;
    assert_eq!(
        (status, error.code),
        (StatusCode::CONFLICT, ErrorCode::Outdated)
    );
    assert_eq!(comments(&work).await, [said]);
}

#[sqlx::test]
async fn who_has_no_access_learns_nothing_of_a_document(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let eve = enroll(&pool, "eve").await;
    let goal = work.document().await;
    let said = comment(&work, goal, &saying(1, "why", "Speed", "Of what?")).await;
    for document in [goal, work.description().await, DocumentId::new(7)] {
        let path = path(document);
        let hidden = (StatusCode::NOT_FOUND, ErrorCode::DocumentNotFound);
        let mut answers: Vec<(_, ErrorBody)> = vec![get_as(&pool, eve, &path).await];
        for field in ["why", "text"] {
            answers.push(post_as(&pool, eve, &path, &saying(1, field, "Speed", "Why?")).await);
        }
        for (status, error) in answers {
            assert_eq!((status, error.code), hidden, "{path}");
        }
    }
    let reply = json!({"text": "Yes", "resolve": false});
    for (path, body) in [
        (resolving(said.id), &Value::Null),
        (reopening(said.id), &Value::Null),
        (replying(said.id), &reply),
    ] {
        let (status, error): (_, ErrorBody) = post_as(&pool, eve, &path, body).await;
        assert_eq!(
            (status, error.code),
            (StatusCode::NOT_FOUND, ErrorCode::CommentNotFound),
            "{path}"
        );
    }
    assert_eq!(of_document(&work, goal).await, [said]);
}

async fn said_to(work: &mut Work, job: fn(&Job) -> bool) -> Option<String> {
    let run = work.until_running(job).await;
    read_as(&work.prompt(run).await).map(ToOwned::to_owned)
}

#[sqlx::test]
async fn only_who_reads_the_description_reads_what_is_said_about_it(pool: PgPool) {
    let mut work = Work::new(pool).await;
    describe_as(&work, "Fold sums", 2).await;
    let (goal, description) = (work.document().await, work.description().await);
    comment(&work, goal, &saying(1, "why", "Speed", "Of what?")).await;
    comment(&work, description, &saying(2, "text", "sums", "All?")).await;
    let done = comment(&work, description, &saying(2, "text", "Fold", "Done")).await;
    resolve(&work, &done).await;
    let of_the_goal = about("About this passage of the goal", "Speed", "Of what?");
    let of_the_issue = about("About this passage of the description", "sums", "All?");
    let both = format!("{of_the_goal}\n\n{of_the_issue}");

    assert_eq!(said_to(&mut work, is_plan).await, Some(both));
    assert_eq!(
        said_to(&mut work, is_writing).await.as_ref(),
        Some(&of_the_goal)
    );
    describe_as(&work, "Fold all sums", 3).await;
    let outdated = about(
        "About an earlier version of a passage of the description",
        "sums",
        "All?",
    );
    let to_build = format!("{of_the_goal}\n\n{outdated}");
    assert_eq!(said_to(&mut work, is_build).await, Some(to_build));
    let check = work.until_running(is_check).await;
    let passed = RunResult::Checked {
        results: vec![CheckResult {
            name: "folds".to_owned(),
            verdict: Verdict::Passed,
        }],
        map: Vec::new(),
    };
    work.give(check, &handed_in(passed)).await;
    assert_eq!(said_to(&mut work, is_review).await, Some(of_the_goal));
}

#[sqlx::test]
async fn comments_from_before_those_on_documents_stay(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let cover = json!({"kind": "criterion", "id": "folds", "revision": 1});
    let body = json!({"about": {"kind": "cover", "cover": cover}, "text": "Sums too"});
    let to_the_issue = format!("/api/issues/{}/comments", work.issue);
    let (_, said): (_, Comment) = post(&pool, &to_the_issue, &body).await;
    for script in [
        include_str!("before_comments_on_documents.sql"),
        include_str!("../../migrations/0015_comment_on_documents.sql"),
    ] {
        sqlx::raw_sql(script).execute(&pool).await.unwrap();
    }
    // A connection remembers the types from before.
    work.pool = PgPool::connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();
    assert_eq!(comments(&work).await, [said]);
}
