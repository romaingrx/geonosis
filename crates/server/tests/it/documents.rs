//! What holds for every text that people edit. The rules of one kind are tested with it.

use std::time::Duration;

use api::{
    changes::{ChangeDetails, Covered},
    comments::{Comment, CommentPart},
    documents as wire,
    errors::{ErrorBody, ErrorCode},
    goals::GoalText,
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    ids::{DocumentId, RunId},
    issues::IssueState,
    steps::Step,
};
use serde_json::json;
use server::{
    documents::{Content, DocumentError, Documents, Kind, SaveError, Stored, VersionNumber},
    goals::Words,
    issues::Description,
};
use sqlx::{PgPool, types::Uuid};
use tokio::time::timeout;

use crate::{
    assignment::{is_build, is_plan},
    client::{enroll, get, get_as, member, post, post_as},
    history::facts,
    work::{Work, goal_text, service},
};

/// Content that differs only in this text, and keeps to the rules of its kind.
trait Sample: Content {
    fn saying(text: &str) -> Self;
    fn wire(&self) -> wire::Content;
}

impl Sample for Words {
    fn saying(text: &str) -> Self {
        Self::parse(GoalText {
            why: text.to_owned(),
            ..goal_text()
        })
        .unwrap()
    }

    fn wire(&self) -> wire::Content {
        wire::Content::Goal(self.saved().clone())
    }
}

impl Sample for Description {
    fn saying(text: &str) -> Self {
        Self::parse(wire::Markdown {
            text: text.to_owned(),
        })
        .unwrap()
    }

    fn wire(&self) -> wire::Content {
        wire::Content::Description(self.saved().clone())
    }
}

/// Runs the rules for each kind that the database knows. A kind without an arm does not
/// compile.
macro_rules! for_each_kind {
    ($pool:expr, $rule:ident) => {
        let kinds: Vec<Kind> = sqlx::query_scalar("select unnest(enum_range(null::document_kind))")
            .fetch_all(&$pool)
            .await
            .unwrap();
        let work = Work::new($pool).await;
        for kind in kinds {
            match kind {
                Kind::Goal => $rule::<Words>(&work, work.document().await).await,
                Kind::Description => $rule::<Description>(&work, work.description().await).await,
            }
        }
    };
}

async fn save<C: Sample>(
    work: &Work,
    document: DocumentId,
    read: VersionNumber,
    text: &str,
) -> Result<VersionNumber, SaveError<C::Refused>> {
    let documents: Documents = service(&work.pool, Caller::Web(work.ada));
    documents.save(document, read, &C::saying(text)).await
}

async fn numbers(work: &Work, document: DocumentId) -> Vec<i32> {
    let documents: Documents = service(&work.pool, Caller::Web(work.ada));
    let versions = documents.versions(document).await.unwrap();
    versions.iter().map(|one| one.number.get()).collect()
}

#[sqlx::test]
async fn nobody_overwrites_a_version_that_they_did_not_see(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let (first, second) = tokio::join!(
            save::<C>(work, document, VersionNumber::FIRST, "Size"),
            save::<C>(work, document, VersionNumber::FIRST, "Clarity"),
        );
        let (saved, refused) = if first.is_ok() {
            (first, second)
        } else {
            (second, first)
        };
        let newest = saved.unwrap();
        assert_eq!(newest, VersionNumber::new(2));
        assert!(
            matches!(refused, Err(SaveError::Outdated { newest: found }) if found == newest),
            "{refused:?}"
        );
        assert_eq!(numbers(work, document).await, [2, 1]);
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn every_version_keeps_its_content(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let bob = member(&work.pool, "bob").await;
        let (ada, bob) = (Caller::Web(work.ada), Caller::Web(bob));
        for (caller, read, text) in [(ada, 1, "Size"), (bob, 2, "Clarity")] {
            let documents: Documents = service(&work.pool, caller);
            let read = VersionNumber::new(read);
            let content = C::saying(text);
            documents.save(document, read, &content).await.unwrap();
        }
        let documents: Documents = service(&work.pool, ada);
        let listed = documents.versions(document).await.unwrap();
        let by: Vec<_> = listed
            .iter()
            .map(|one| (one.number.get(), one.by.as_str()))
            .collect();
        assert_eq!(by, [(3, "bob"), (2, "ada"), (1, "ada")]);
        for (number, text) in [(2, "Size"), (3, "Clarity")] {
            let number = VersionNumber::new(number);
            let stored = documents.version(document, number).await.unwrap();
            let content = serde_json::to_value(C::saying(text).saved()).unwrap();
            assert_eq!(
                (stored.info.number, stored.kind, stored.content),
                (number, C::KIND, content)
            );
        }
        let missing = documents.version(document, VersionNumber::new(4)).await;
        assert!(matches!(missing, Err(DocumentError::NotFound)));

        let subject = format!("document/{}", Uuid::from_u128(document.get()));
        let saved = |from, to| {
            let version = json!({"version": {"from": from, "to": to}});
            ("document.saved".to_owned(), version)
        };
        assert_eq!(
            facts(&work.pool, &subject).await,
            [saved(1, 2), saved(2, 3)]
        );
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn the_same_content_is_no_new_version(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let read = save::<C>(work, document, VersionNumber::FIRST, "Size").await;
        let read = read.unwrap();
        let again = save::<C>(work, document, read, "Size").await.unwrap();
        assert_eq!(again, read);
        assert_eq!(numbers(work, document).await, [2, 1]);
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn nothing_is_saved_when_the_history_is_not(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        sqlx::query("alter table event rename to another")
            .execute(&work.pool)
            .await
            .unwrap();
        let failed = save::<C>(work, document, VersionNumber::FIRST, "Size").await;
        sqlx::query("alter table another rename to event")
            .execute(&work.pool)
            .await
            .unwrap();
        assert!(matches!(failed, Err(SaveError::Database(_))), "{failed:?}");
        assert_eq!(numbers(work, document).await, [1]);
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn a_person_without_a_role_learns_nothing(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let eve = enroll(&work.pool, "eve").await;
        let documents: Documents = service(&work.pool, Caller::Web(eve));
        let listed = documents.versions(document).await;
        assert!(matches!(listed, Err(DocumentError::NotFound)), "{listed:?}");
        let version = documents.version(document, VersionNumber::FIRST).await;
        assert!(matches!(version, Err(DocumentError::NotFound)));
        let outdated = VersionNumber::new(9);
        let saved = documents.save(document, outdated, &C::saying("Size")).await;
        assert!(matches!(saved, Err(SaveError::NotFound)), "{saved:?}");
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn a_run_neither_reads_nor_saves_a_document(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let id: Uuid = sqlx::query_scalar("select id from run")
            .fetch_one(&work.pool)
            .await
            .unwrap();
        let run = Caller::Run(RunId::new(id.as_u128()));
        let documents: Documents = service(&work.pool, run);
        let listed = documents.versions(document).await;
        assert!(listed.is_err(), "{listed:?}");
        let version = documents.version(document, VersionNumber::FIRST).await;
        assert!(version.is_err(), "{version:?}");
        let new = C::saying("Size");
        let saved = documents.save(document, VersionNumber::FIRST, &new).await;
        assert!(saved.is_err(), "{saved:?}");
        assert_eq!(numbers(work, document).await, [1]);
    }
    let mut work = Work::new(pool).await;
    work.until_running(is_plan).await;
    rule::<Words>(&work, work.document().await).await;
    rule::<Description>(&work, work.description().await).await;
}

#[sqlx::test]
async fn who_waits_for_a_version_reads_it(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let mut first = work.pool.begin().await.unwrap();
        sqlx::query(
            "with saved as (
                update document set version = 2 where id = $1 returning id
            )
            insert into document_version (document_id, number, content, saved_by)
            select id, 2, content, saved_by from saved join document_version on document_id = id",
        )
        .bind(Uuid::from_u128(document.get()))
        .execute(&mut *first)
        .await
        .unwrap();
        let second = save::<C>(work, document, VersionNumber::new(2), "Size");
        let commit = async {
            let waiting = "select count(*) from pg_stat_activity
                where datname = current_database() and wait_event_type = 'Lock'";
            while work.number(waiting).await == 0 {}
            first.commit().await.unwrap();
        };
        let both = async { tokio::join!(second, commit) };
        let (saved, ()) = timeout(Duration::from_secs(10), both).await.unwrap();
        assert_eq!(saved.unwrap(), VersionNumber::new(3));
    }
    for_each_kind!(pool, rule);
}

#[sqlx::test]
async fn the_page_saves_lists_and_reads_versions(pool: PgPool) {
    async fn rule<C: Sample>(work: &Work, document: DocumentId) {
        let path = format!(
            "/api/documents/{}/versions",
            Uuid::from_u128(document.get())
        );
        let new = C::saying("Size").wire();
        let save = json!({"read": 1, "content": new});
        let (ok, saved): (_, wire::SavedVersion) = post(&work.pool, &path, &save).await;
        assert_eq!((ok, saved.number), (StatusCode::OK, 2));
        let (conflict, refused): (_, ErrorBody) = post(&work.pool, &path, &save).await;
        assert_eq!(
            (conflict, refused.code),
            (StatusCode::CONFLICT, ErrorCode::Outdated)
        );

        let (_, listed): (_, wire::Versions) = get(&work.pool, &path).await;
        let numbers: Vec<_> = listed.items.iter().map(|one| one.number).collect();
        assert_eq!(numbers, [2, 1]);
        let (_, second): (_, wire::Version) = get(&work.pool, &format!("{path}/2")).await;
        assert_eq!((&second.info, second.content), (&listed.items[0], new));

        let eve = enroll(&work.pool, "eve").await;
        for hidden in [path.clone(), format!("{path}/1")] {
            let (unseen, error): (_, ErrorBody) = get_as(&work.pool, eve, &hidden).await;
            assert_eq!(unseen, StatusCode::NOT_FOUND);
            assert_eq!(error.code, ErrorCode::DocumentNotFound);
        }
        let (status, _): (_, ErrorBody) = post_as(&work.pool, eve, &path, &save).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }
    for_each_kind!(pool, rule);
}

/// All that depends on the versions of the goal.
#[derive(Debug, PartialEq)]
struct Seen {
    document: DocumentId,
    versions: Vec<Stored>,
    change: ChangeDetails,
}

async fn seen(work: &Work) -> Seen {
    let documents: Documents = service(&work.pool, Caller::Web(work.ada));
    let document = work.document().await;
    let mut versions = Vec::new();
    for one in documents.versions(document).await.unwrap() {
        versions.push(documents.version(document, one.number).await.unwrap());
    }
    let (status, change) = get(&work.pool, &format!("/api/issues/{}/change", work.issue)).await;
    assert_eq!(status, StatusCode::OK);
    Seen {
        document,
        versions,
        change,
    }
}

#[sqlx::test]
async fn the_edits_of_goals_become_versions(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let folds = CommentPart::Cover {
        cover: Covered::Criterion {
            id: "folds".to_owned(),
            revision: 1,
        },
    };
    let (_, _): (_, Comment) = post(
        &pool,
        &format!("/api/issues/{}/comments", work.issue),
        &json!({"about": folds, "text": "Also sums?"}),
    )
    .await;
    let second = work
        .edit_goal(
            VersionNumber::FIRST,
            GoalText {
                outcome: "Sums are folded".to_owned(),
                ..goal_text()
            },
        )
        .await;
    let bob = member(&pool, "bob").await;
    let third = Words::parse(GoalText {
        why: "Size".to_owned(),
        outcome: "Sums are folded".to_owned(),
        ..goal_text()
    });
    let agent_of_bob = Caller::Geo(bob);
    work.save_goal(agent_of_bob, second, &third.unwrap())
        .await
        .unwrap();
    work.run_until(|step| *step == Step::Advance(IssueState::Build))
        .await;

    let mut before = seen(&work).await;
    for run in &mut before.change.runs {
        run.description = None;
    }
    assert_eq!(before.versions.len(), 3);
    assert_eq!(before.change.comments[0].words, "It folds");

    for script in [
        include_str!("before_comments_on_documents.sql"),
        include_str!("before_descriptions.sql"),
        include_str!("before_documents.sql"),
        include_str!("../../migrations/0011_create_document.sql"),
        include_str!("../../migrations/0013_add_document_kind_description.sql"),
        include_str!("../../migrations/0014_create_issue_description.sql"),
        include_str!("../../migrations/0015_comment_on_documents.sql"),
    ] {
        sqlx::raw_sql(script).execute(&pool).await.unwrap();
    }
    // A connection remembers the types from before.
    work.pool = PgPool::connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();

    assert_eq!(seen(&work).await, before);
    // Without the yes, it asks for one again.
    work.until_running(is_build).await;
}
