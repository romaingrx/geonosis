//! What Postgres refuses, whatever the code does.

use std::iter;

use kernel::ids::AppId;
use sqlx::{PgPool, types::Uuid};
use tokio::task::JoinSet;

use crate::client::{ada, enroll, key};

const COMMIT: &str = "0123456789012345678901234567890123456789";

/// The name of the rule that refused the write.
fn rule(result: sqlx::Result<Uuid>) -> String {
    let error = result.unwrap_err();
    let database = error.as_database_error().unwrap();
    database.constraint().unwrap().to_owned()
}

async fn issue(pool: &PgPool, problem: Option<&str>) -> sqlx::Result<Uuid> {
    let owner = key(ada(pool).await);
    sqlx::query_scalar(
        r#"with described as (
            insert into document (kind, product) values ('description', 'poggle') returning id
        ), written as (
            insert into document_version (document_id, number, content, saved_by)
            select id, 1, '{"text": ""}', $1 from described
        )
        insert into issue (id, product, title, owner_id, state, event_key)
        select id, 'poggle', 'Any', $1, 'plan', $2 from described returning id"#,
    )
    .bind(owner)
    .bind(problem)
    .fetch_one(pool)
    .await
}

async fn check_run(pool: &PgPool, issue: Uuid) -> Uuid {
    sqlx::query_scalar(
        "insert into run
            (product, issue_id, attempt, job, place, app_id, person_id, core_version, expires_at)
        select 'poggle', id, 1, 'check', 'pod', $2, owner_id, '1', now() from issue where id = $1
        returning id",
    )
    .bind(issue)
    .bind(Uuid::from_u128(AppId::CORE.get()))
    .fetch_one(pool)
    .await
    .unwrap()
}

async fn build(pool: &PgPool, issue: Uuid, person: Uuid) -> sqlx::Result<Uuid> {
    sqlx::query_scalar(
        "insert into run
            (product, issue_id, attempt, job, place, app_id, person_id, core_version, expires_at)
        values ('poggle', $1, 1, 'build', 'local', $3, $2, '1', now()) returning id",
    )
    .bind(issue)
    .bind(person)
    .bind(Uuid::from_u128(AppId::GEO.get()))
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
            (product, issue_id, attempt, job, place, app_id, person_id, core_version, expires_at,
             purpose, repo, base_commit, head_commit, proof_id)
        select 'poggle', id, 1, 'land', 'core', $6, owner_id, '1', now(), $2::text::purpose,
            'a/poggle', $3, $4, $5 from issue where id = $1
        returning id",
    )
    .bind(landing.issue)
    .bind(landing.purpose)
    .bind(landing.base)
    .bind(landing.head)
    .bind(landing.proof)
    .bind(Uuid::from_u128(AppId::CORE.get()))
    .fetch_one(pool)
    .await
}

#[sqlx::test]
async fn a_landing_without_its_main_head_or_proof_is_refused(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let proof = check_run(&pool, id).await;
    for purpose in ["change", "revert"] {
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
        let ended = sqlx::query_scalar(
            "update run set status = 'ended', outcome = 'wrong_check', ended_at = now() where id = $1
            returning id",
        )
        .bind(saved)
        .fetch_one(&pool)
        .await;
        assert_eq!(rule(ended), "the_outcome_fits_the_job");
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
    let person = key(ada(&pool).await);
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
    let person = key(ada(&pool).await);
    let answer = |by: Uuid, kind: &'static str| {
        sqlx::query_scalar::<_, Uuid>(
            "insert into decision
                (product, issue_id, subject, version, question, asked_id, input, answer,
                 reason, answered_by, answered_by_kind, answered_at)
            values ('poggle', $3, 'merge', '1', 'Merge it?', $1, jsonb_build_object('kind', 'pick', 'options', '[]'::jsonb), 'yes',
                'Good', $2, $4::actor_kind, now())
            returning id",
        )
        .bind(person)
        .bind(by)
        .bind(id)
        .bind(kind)
        .fetch_one(&pool)
    };
    let geo = Uuid::from_u128(AppId::GEO.get());
    answer(person, "person").await.unwrap();
    assert_eq!(
        rule(answer(geo, "app").await),
        "only_a_person_answers_for_a_person"
    );
    assert_eq!(
        rule(answer(geo, "person").await),
        "decision_answered_by_answered_by_kind_fkey"
    );
}

/// Rows that break one rule each, and are right in everything else.
const REFUSED: [(&str, &str); 59] = [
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
    ("run_person_id_fkey", "update run set person_id = app_id"),
    ("run_app_id_fkey", "update run set app_id = person_id"),
    (
        "only_pods_have_an_image",
        "update run set job = 'build', place = 'local', image = 'sha256:1'",
    ),
    (
        "a_result_from_a_pod_has_its_image",
        "update run set report = '{}'",
    ),
    ("an_agent_is_whole", "update run set harness = 'claude-code'"),
    (
        "an_agent_is_whole",
        "update run set provider = 'anthropic', model_asked = 'claude'",
    ),
    ("an_agent_is_whole", "update run set effort = 'high'"),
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
        "update run set status = 'ended', outcome = 'wrong_check', ended_at = now(), job = 'review'",
    ),
    (
        "only_a_build_leaves_the_pods",
        "update run set place = 'core'",
    ),
    (
        "only_a_build_leaves_the_pods",
        "update run set place = 'local'",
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
        "an_answer_is_whole",
        "update decision set answer = 'a', reason = 'b', answered_by_kind = 'person',
            answered_at = now()",
    ),
    (
        "only_an_answer_has_a_reason",
        "update decision set reason = 'b'",
    ),
    (
        "an_approval_asks_a_person",
        "update decision set subject = 'trust', asked_id = null, answer = 'yes', reason = 'b',
            answered_by = (select id from app limit 1),
            answered_by_kind = 'app', answered_at = now()",
    ),
    (
        "an_approval_names_its_object",
        "update decision set subject = 'goal'",
    ),
    (
        "an_approval_names_its_object",
        "update decision set subject = 'failed_check'",
    ),
    (
        "an_approval_names_its_object",
        "update decision set subject = 'merge'",
    ),
    (
        "an_approval_is_yes_or_no",
        "update decision set subject = 'merge', issue_id = (select id from issue),
            answer = 'maybe', reason = 'b', answered_by = asked_id,
            answered_by_kind = 'person', answered_at = now()",
    ),
    (
        "only_a_person_answers_about_a_run",
        "update decision set asked_id = null, run_id = (select id from run), answer = 'a',
            reason = 'b', answered_by = (select id from app limit 1),
            answered_by_kind = 'app', answered_at = now()",
    ),
    // Sessions.
    (
        "a_hash_of_sha256",
        "insert into session (token_hash, person_id) select 'token', id from person",
    ),
    (
        "session_person_id_fkey",
        "insert into session (token_hash, person_id) select sha256(''), id from app limit 1",
    ),
    // Maps.
    (
        "map_commit_check",
        "insert into map (product, commit, shape) values ('poggle', 'main', '{}')",
    ),
    (
        "map_shape_check",
        "insert into map (product, commit, shape) values ('poggle', repeat('a', 40), '[]')",
    ),
    (
        "an_input_is_complete",
        "insert into decision (product, subject, version, question, asked_id, input)
        select 'poggle', 'question', '1', 'Which one?', id, '{\"kind\": \"pick\"}' from person",
    ),
    (
        "an_input_is_complete",
        "insert into decision (product, subject, version, question, asked_id, input)
        select 'poggle', 'question', '1', 'Which one?', id, '{\"kind\": \"guess\"}' from person",
    ),
    // The history.
    (
        "the_actor_is_named",
        "insert into event (source, id, type, subject, time, version, data, actor_id)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', null",
    ),
    (
        "the_actor_is_named",
        "insert into event (source, id, type, subject, time, version, data, actor_id)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', id from app limit 1",
    ),
    (
        "the_actor_is_named",
        "insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind, outside)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', id, 'app', 'github/ada' from app limit 1",
    ),
    (
        "event_actor_id_actor_kind_fkey",
        "insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', id, 'person' from app limit 1",
    ),
    (
        "only_an_app_acts_for_a_person",
        "insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind, person_id)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', id, 'person', id from person",
    ),
    (
        "a_run_acts_for_a_person",
        "insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind, run_id)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', app_id, 'app', id from run",
    ),
    (
        "its_run_has_this_app_and_person",
        "insert into event (source, id, type, subject, time, version, data, actor_id, actor_kind, person_id, run_id)
        select 'geonosis', '2', 'test', 'issue/1', now(), 1, '{}', app.id, 'app', person_id, run.id from run join app on app.id <> app_id limit 1",
    ),
    // Who needs a person gets no app.
    (
        "issue_owner_id_fkey",
        "update issue set owner_id = (select id from app limit 1)",
    ),
    (
        "goal_owner_id_fkey",
        "insert into goal (id, product, owner_id) select id, 'poggle', id from app limit 1",
    ),
    (
        "person_id_kind_fkey",
        "insert into person (id, login) select id, 'geo' from app limit 1",
    ),
    (
        "app_id_kind_fkey",
        "insert into app (id) select id from person",
    ),
    (
        "a_run_asks_about_its_issue",
        "update decision set from_run = true",
    ),
];

#[sqlx::test]
async fn a_row_that_breaks_a_rule_is_refused(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    check_run(&pool, id).await;
    sqlx::raw_sql(
        "insert into decision (product, subject, version, question, asked_id, input)
        select 'poggle', 'question', '1', 'Which one?', id, jsonb_build_object('kind', 'pick', 'options', '[]'::jsonb) from person;",
    )
    .execute(&pool)
    .await
    .unwrap();
    assert_refused(&pool, &REFUSED).await;
}

async fn assert_refused(pool: &PgPool, changes: &[(&str, &'static str)]) {
    for (expected, change) in changes {
        let error = sqlx::query(*change).execute(pool).await.unwrap_err();
        let database = error.as_database_error().unwrap();
        let found = database.constraint().unwrap_or_default();
        assert!(found.starts_with(expected), "{change}\n{found}");
    }
}

/// Changes to the history, and to what it points to.
const FINAL: [(&str, &str); 19] = [
    ("the_history_is_final", "update event set type = 'other'"),
    ("the_history_is_final", "delete from event"),
    ("the_history_is_final", "truncate event"),
    (
        "a_version_is_final",
        "update document_version set content = '{}'",
    ),
    ("a_version_is_final", "delete from document_version"),
    ("a_version_is_final", "truncate document_version cascade"),
    (
        "a_version_follows_the_last_one",
        "insert into document_version (document_id, number, content, saved_by)
        select document_id, 3, content, saved_by from document_version",
    ),
    (
        "a_document_has_its_version",
        "update document set version = 2",
    ),
    ("versions_only_rise", "update document set version = 1"),
    ("a_goal_is_a_document", "update goal set product = 'other'"),
    ("a_result_is_final", "update run set report = '{}'"),
    ("a_result_is_final", "update run set input = '{\"a\": 1}'"),
    ("a_result_is_final", "delete from run"),
    ("results_are_final", "truncate run cascade"),
    ("an_answer_is_final", "update decision set answer = 'no'"),
    ("an_answer_is_final", "update decision set reason = 'Other'"),
    ("an_answer_is_final", "update decision set version = '2'"),
    ("an_answer_is_final", "delete from decision"),
    ("answers_are_final", "truncate decision"),
];

#[sqlx::test]
async fn nobody_can_change_what_happened(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    check_run(&pool, id).await;
    sqlx::raw_sql(
        "update run set status = 'ended', outcome = 'failed', ended_at = now(), report = '{}',
            image = 'sha256:1';
        insert into decision (product, subject, version, question, asked_id, input, answer,
            reason, answered_by, answered_by_kind, answered_at)
        select 'poggle', 'question', '1', 'Which one?', id, jsonb_build_object('kind', 'pick', 'options', '[]'::jsonb), 'yes', 'Good', id, 'person',
            now() from person;
        with new as (
            insert into document (kind, product) values ('goal', 'poggle') returning id
        ), words as (
            insert into document_version (document_id, number, content, saved_by)
            select new.id, 1, '{}', person.id from new, person
        )
        insert into goal (id, product, owner_id)
        select new.id, 'poggle', person.id from new, person;",
    )
    .execute(&pool)
    .await
    .unwrap();
    assert_refused(&pool, &FINAL).await;
}

#[sqlx::test]
async fn a_failed_run_keeps_what_it_found(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    check_run(&pool, id).await;
    sqlx::query(
        "update run set status = 'ended', outcome = 'failed', ended_at = now(),
            summary = 'It drops errors', report = '{}', image = 'sha256:1'",
    )
    .execute(&pool)
    .await
    .unwrap();
}

#[sqlx::test]
async fn a_person_is_asked_once_also_about_long_words(pool: PgPool) {
    issue(&pool, None).await.unwrap();
    // Words that do not compress, because an index refuses a long value.
    let long: String = iter::repeat_with(|| Uuid::new_v4().to_string())
        .take(300)
        .collect();
    let ask = || {
        sqlx::query_scalar::<_, Uuid>(
            "insert into decision (product, subject, version, question, asked_id, input)
            select 'poggle', 'question', $1, 'Which one?', id, jsonb_build_object('kind', 'pick', 'options', '[]'::jsonb) from person returning id",
        )
        .bind(&long)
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
            "with words as (
                insert into document (kind, product) values ('goal', $2) returning id
            ), version as (
                insert into document_version (document_id, number, content, saved_by)
                select words.id, 1, '{}', person.id from words, person
            ), new as (
                insert into goal (id, product, owner_id)
                select words.id, $2, person.id from words, person returning id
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
    let left_over: i64 = sqlx::query_scalar(
        "select count(*) from actor left join person using (id) left join app using (id)
        where num_nonnulls(person.login, app.kind) <> 1",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(left_over, 0, "an actor is neither a person nor an app");
}

#[sqlx::test]
async fn the_apps_of_the_code_are_saved(pool: PgPool) {
    let saved: Vec<(Uuid, String)> =
        sqlx::query_as("select id, name from app join actor using (id) order by id")
            .fetch_all(&pool)
            .await
            .unwrap();
    let app = |id: AppId, name: &str| (Uuid::from_u128(id.get()), name.to_owned());
    assert_eq!(
        saved,
        [
            app(AppId::CORE, "Geonosis"),
            app(AppId::FACTORY, "Factory"),
            app(AppId::GEO, "geo"),
        ]
    );
}

#[sqlx::test]
async fn an_account_belongs_to_one_person_who_has_no_other_there(pool: PgPool) {
    let (ada, bob) = (enroll(&pool, "ada").await, enroll(&pool, "bob").await);
    let link = async |person, id: &str| {
        let sql = "insert into account (system, id, person_id) values ('github', $1, $2)
            returning person_id";
        let linked = sqlx::query_scalar(sql).bind(id).bind(key(person));
        linked.fetch_one(&pool).await
    };
    link(ada, "7").await.unwrap();
    assert_eq!(rule(link(bob, "7").await), "account_pkey");
    assert_eq!(rule(link(ada, "8").await), "one_account_in_each_system");
    assert_eq!(rule(link(bob, "").await), "account_id_check");
}

#[sqlx::test]
async fn a_comment_keeps_its_words_and_names_who_resolved_it(pool: PgPool) {
    let id = issue(&pool, None).await.unwrap();
    let person = key(ada(&pool).await);
    let comment: Uuid = sqlx::query_scalar(
        "insert into comment (issue_id, about, text, written_by) values ($1, '{}', 'Why?', $2)
        returning id",
    )
    .bind(id)
    .bind(person)
    .fetch_one(&pool)
    .await
    .unwrap();
    let change = async |sql: &'static str| {
        let changed = sqlx::query_scalar(sql).bind(comment).fetch_one(&pool);
        changed.await
    };
    for (sql, refused_by) in [
        (
            "update comment set text = 'No' where id = $1 returning id",
            "a_comment_is_final",
        ),
        (
            "delete from comment where id = $1 returning id",
            "a_comment_is_final",
        ),
        (
            "update comment set resolved_at = now() where id = $1 returning id",
            "who_resolved_it_is_named",
        ),
    ] {
        assert_eq!(rule(change(sql).await), refused_by);
    }
    let resolve = "update comment set resolved_at = now(), resolved_by = written_by
        where id = $1 returning id";
    let reopen = "update comment set resolved_at = null, resolved_by = null
        where id = $1 returning id";
    assert_eq!(change(resolve).await.unwrap(), comment);
    assert_eq!(rule(change(resolve).await), "who_resolved_it_stays");
    assert_eq!(change(reopen).await.unwrap(), comment);
}
