//! What Postgres refuses, whatever the code does.

use server::people::{InvalidLogin, Login};
use sqlx::{PgPool, types::Uuid};
use tokio::task::JoinSet;

use crate::client::{ada, enroll};

const COMMIT: &str = "0123456789012345678901234567890123456789";

/// The name of the rule that refused the write.
fn rule(result: sqlx::Result<Uuid>) -> String {
    let error = result.unwrap_err();
    let database = error.as_database_error().unwrap();
    database.constraint().unwrap().to_owned()
}

async fn issue(pool: &PgPool, problem: Option<&str>) -> sqlx::Result<Uuid> {
    let owner = Uuid::from_u128(ada(pool).await.get());
    sqlx::query_scalar(
        "insert into issue (product, title, owner_id, state, event_key)
        values ('poggle', 'Any', $1, 'plan', $2) returning id",
    )
    .bind(owner)
    .bind(problem)
    .fetch_one(pool)
    .await
}

async fn check_run(pool: &PgPool, issue: Uuid) -> Uuid {
    sqlx::query_scalar(
        "insert into run (product, issue_id, attempt, job, place, core_version, expires_at)
        values ('poggle', $1, 1, 'check', 'pod', '1', now()) returning id",
    )
    .bind(issue)
    .fetch_one(pool)
    .await
    .unwrap()
}

async fn build(pool: &PgPool, issue: Uuid, person: Uuid) -> sqlx::Result<Uuid> {
    sqlx::query_scalar(
        "insert into run
            (product, issue_id, attempt, job, place, person_id, core_version, expires_at)
        values ('poggle', $1, 1, 'build', 'local', $2, '1', now()) returning id",
    )
    .bind(issue)
    .bind(person)
    .fetch_one(pool)
    .await
}

struct Landing {
    issue: Uuid,
    purpose: &'static str,
    base: Option<&'static str>,
    head: Option<&'static str>,
    proof: Option<Uuid>,
}

async fn land(pool: &PgPool, landing: &Landing) -> sqlx::Result<Uuid> {
    sqlx::query_scalar(
        "insert into run
            (product, issue_id, attempt, job, place, core_version, expires_at, purpose, repo,
             base_commit, head_commit, proof_id)
        values ('poggle', $1, 1, 'land', 'core', '1', now(), $2::text::purpose, 'a/poggle',
            $3, $4, $5)
        returning id",
    )
    .bind(landing.issue)
    .bind(landing.purpose)
    .bind(landing.base)
    .bind(landing.head)
    .bind(landing.proof)
    .fetch_one(pool)
    .await
}

#[sqlx::test]
async fn a_landing_without_its_main_head_or_proof_is_refused(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let proof = check_run(&pool, id).await;
    for purpose in ["change", "revert", "publish"] {
        let whole = || Landing {
            issue: id,
            purpose,
            base: Some(COMMIT),
            head: Some(COMMIT),
            proof: Some(proof),
        };
        for incomplete in [
            Landing {
                base: None,
                ..whole()
            },
            Landing {
                head: None,
                ..whole()
            },
            Landing {
                proof: None,
                ..whole()
            },
        ] {
            assert_eq!(rule(land(&pool, &incomplete).await), "a_landing_is_whole");
        }
        let saved = land(&pool, &whole()).await.unwrap();
        assert_eq!(
            rule(land(&pool, &whole()).await),
            "one_landing_for_each_repo"
        );
        sqlx::query("delete from run where id = $1")
            .bind(saved)
            .execute(&pool)
            .await
            .unwrap();
    }
}

#[sqlx::test]
async fn a_landing_cannot_use_the_proof_of_another_issue(pool: PgPool) {
    let other = issue(&pool, None).await.unwrap();
    let landing = Landing {
        issue: issue(&pool, None).await.unwrap(),
        purpose: "change",
        base: Some(COMMIT),
        head: Some(COMMIT),
        proof: Some(check_run(&pool, other).await),
    };
    assert_eq!(
        rule(land(&pool, &landing).await),
        "run_proof_id_issue_id_fkey"
    );
}

#[sqlx::test]
async fn one_of_many_claims_wins(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let person = Uuid::from_u128(ada(&pool).await.get());
    let mut claims = JoinSet::new();
    for _ in 0..8_u8 {
        let pool = pool.clone();
        claims.spawn(async move { build(&pool, id, person).await });
    }
    let (won, lost): (Vec<_>, Vec<_>) =
        claims.join_all().await.into_iter().partition(Result::is_ok);
    assert_eq!((won.len(), lost.len()), (1, 7));
    for claim in lost {
        assert_eq!(rule(claim), "one_build_for_each_issue");
    }
}

#[sqlx::test]
async fn an_alert_that_fires_twice_opens_one_issue(pool: PgPool) {
    let first = issue(&pool, Some("disk is full")).await.unwrap();
    assert_eq!(
        rule(issue(&pool, Some("disk is full")).await),
        "one_open_issue_for_each_problem"
    );

    sqlx::query("update issue set state = 'closed', dropped_because = 'Fixed' where id = $1")
        .bind(first)
        .execute(&pool)
        .await
        .unwrap();
    issue(&pool, Some("disk is full")).await.unwrap();
}

#[sqlx::test]
async fn only_a_person_can_answer_for_a_person(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let person = Uuid::from_u128(ada(&pool).await.get());
    let answer = |by: &'static str| {
        sqlx::query_scalar::<_, Uuid>(
            "insert into decision
                (product, issue_id, subject, version, question, asked_id, options, answer,
                 reason, answered_by, answered_person_id, answered_at)
            values ('poggle', $3, 'merge', '1', 'Merge it?', $1, '[]', 'yes',
                'Good', $2::text::actor_kind, $1, now())
            returning id",
        )
        .bind(person)
        .bind(by)
        .bind(id)
        .fetch_one(&pool)
    };
    answer("person").await.unwrap();
    assert_eq!(
        rule(answer("geo").await),
        "only_a_person_answers_for_a_person"
    );
}

/// Rows that break one rule each, and are right in everything else.
const REFUSED: [(&str, &str); 37] = [
    // Issues. The one that exists is in Plan.
    (
        "a_drop_closes",
        "update issue set dropped_because = 'No use'",
    ),
    ("planned_before_build", "update issue set state = 'build'"),
    (
        "planned_before_build",
        "update issue set state = 'build', covers = '[1]'",
    ),
    ("issue_repos_check", "update issue set repos = '{NULL}'"),
    ("issue_repos_check", "update issue set repos = '{\"\"}'"),
    ("issue_covers_check", "update issue set covers = '[null]'"),
    (
        "issue_map_change_check",
        "update issue set map_change = '7'",
    ),
    // Runs.
    (
        "only_a_live_check_has_no_issue",
        "update run set issue_id = null, attempt = null",
    ),
    (
        "a_local_run_has_an_owner",
        "update run set job = 'build', place = 'local'",
    ),
    (
        "a_local_run_has_an_owner",
        "update run set person_id = (select id from person)",
    ),
    ("started_with_a_time", "update run set status = 'started'"),
    (
        "ended_with_an_outcome",
        "update run set status = 'ended', ended_at = now()",
    ),
    (
        "ended_with_an_outcome",
        "update run set outcome = 'stopped', ended_at = now()",
    ),
    (
        "broken_with_a_cause",
        "update run set status = 'ended', outcome = 'broken', ended_at = now()",
    ),
    ("broken_with_a_cause", "update run set cause = 'lost'"),
    (
        "a_pass_leaves_its_output",
        "update run set status = 'ended', outcome = 'failed', ended_at = now(), output = '{}'",
    ),
    (
        "only_a_landing_lands",
        "update run set landed_commit = repeat('a', 40)",
    ),
    ("a_landing_is_whole", "update run set repo = 'a/poggle'"),
    (
        "a_landing_is_whole",
        "update run set job = 'combine', place = 'core'",
    ),
    (
        "a_landing_is_whole",
        "update run set job = 'combine', place = 'core', purpose = 'revert'",
    ),
    (
        "nothing_proves_itself",
        "update run set job = 'combine', place = 'core', purpose = 'revert', proof_id = id",
    ),
    (
        "a_pass_leaves_its_output",
        "update run set status = 'ended', outcome = 'passed', ended_at = now()",
    ),
    (
        "the_outcome_fits_the_job",
        "update run set status = 'ended', outcome = 'failed', ended_at = now(), job = 'judge'",
    ),
    (
        "the_outcome_fits_the_job",
        "update run set status = 'ended', outcome = 'wrong_check', ended_at = now(), job = 'review'",
    ),
    (
        "only_a_build_leaves_the_pods",
        "update run set place = 'core'",
    ),
    (
        "only_a_build_leaves_the_pods",
        "update run set place = 'local', person_id = (select id from person)",
    ),
    (
        "its_issue_is_of_the_same_product",
        "update run set product = 'other'",
    ),
    // Decisions. The one that exists is an open question for a person.
    ("an_answer_is_whole", "update decision set answer = 'yes'"),
    (
        "nobody_waits_unasked",
        "update decision set asked_id = null",
    ),
    (
        "whoever_answered_is_named",
        "update decision set answer = 'a', reason = 'b', answered_by = 'person',
            answered_at = now()",
    ),
    (
        "nothing_outside_answers",
        "update decision set asked_id = null, answer = 'a', reason = 'b',
            answered_by = 'outside', answered_at = now()",
    ),
    (
        "an_approval_asks_a_person",
        "update decision set subject = 'trust', asked_id = null, answer = 'yes', reason = 'b',
            answered_by = 'core', answered_at = now()",
    ),
    (
        "an_approval_names_its_object",
        "update decision set subject = 'goal'",
    ),
    (
        "an_approval_names_its_object",
        "update decision set subject = 'merge'",
    ),
    (
        "an_approval_is_yes_or_no",
        "update decision set subject = 'merge', issue_id = (select id from issue),
            answer = 'maybe', reason = 'b', answered_by = 'person',
            answered_person_id = asked_id, answered_at = now()",
    ),
    (
        "only_a_person_lets_a_run_try_again",
        "update decision set asked_id = null, run_id = (select id from run), answer = 'a',
            reason = 'b', answered_by = 'core', answered_at = now()",
    ),
    // The history. The entry that exists was written by core.
    ("the_actor_is_named", "update event set actor = 'person'"),
];

#[sqlx::test]
async fn a_row_that_breaks_a_rule_is_refused(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    check_run(&pool, id).await;
    sqlx::raw_sql(
        "insert into decision (product, subject, version, question, asked_id, options)
        select 'poggle', 'question', '1', 'Which one?', id, '[]' from person;
        insert into event (source, id, type, subject, time, version, data, actor)
        values ('geonosis', '1', 'issue.created', 'issue/1', now(), 1, '{}', 'core');",
    )
    .execute(&pool)
    .await
    .unwrap();
    for (expected, change) in REFUSED {
        let error = sqlx::query(change).execute(&pool).await.unwrap_err();
        let database = error.as_database_error().unwrap();
        let found = database.constraint().unwrap_or_default();
        assert!(found.starts_with(expected), "{change}\n{found}");
    }
}

#[sqlx::test]
async fn a_failed_run_keeps_what_it_found(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    check_run(&pool, id).await;
    sqlx::query(
        "update run set status = 'ended', outcome = 'failed', ended_at = now(),
            summary = 'It drops errors', report = '{}'",
    )
    .execute(&pool)
    .await
    .unwrap();
}

#[sqlx::test]
async fn a_person_is_asked_once(pool: PgPool) {
    issue(&pool, None).await.unwrap();
    let ask = || {
        sqlx::query_scalar::<_, Uuid>(
            "insert into decision (product, subject, version, question, asked_id, options)
            select 'poggle', 'question', '1', 'Which one?', id, '[]' from person returning id",
        )
        .fetch_one(&pool)
    };
    ask().await.unwrap();
    assert_eq!(rule(ask().await), "one_open_question_for_each_person");
}

#[sqlx::test]
async fn the_goal_of_an_issue_is_of_its_product(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let assign = async |product: &str| {
        sqlx::query_scalar::<_, Uuid>(
            "with new as (
                insert into goal (product, owner_id, outcome, why, horizon, interface, criteria)
                select $2, id, 'Any', 'Any', 'now', '', '[{}]' from person
                returning id
            )
            update issue set goal_id = new.id from new where issue.id = $1 returning issue.id",
        )
        .bind(id)
        .bind(product)
        .fetch_one(&pool)
        .await
    };
    assert_eq!(
        rule(assign("other").await),
        "its_goal_is_of_the_same_product"
    );
    assign("poggle").await.unwrap();
}

#[sqlx::test]
async fn a_login_in_capital_letters_is_the_same_person(pool: PgPool) {
    let person = ada(&pool).await;
    assert_eq!(enroll(&pool, "Ada").await, person);
}

#[test]
fn a_login_cannot_be_empty() {
    assert_eq!(Login::parse(""), Err(InvalidLogin));
}
