//! The enums of Postgres and of the code have the same names.

use kernel::{
    actors::Actor,
    authorization::Role,
    issues::{Builder, IssueState},
    runs::{Cause, Job, Outcome, Place, Purpose, Status},
};
use server::{documents::Kind, people::System};
use sqlx::{AssertSqlSafe, PgPool};

/// The names of all variants, as Postgres writes them. A variant that is missing here
/// does not compile.
macro_rules! names {
    ($type:ident: $($variant:ident),+ $(,)?) => {{
        const fn is_complete(value: &$type) {
            match value {
                $($type::$variant { .. } => ()),+
            }
        }
        let _: fn(&$type) = is_complete;
        [$(snake_case(stringify!($variant))),+].to_vec()
    }};
}

fn snake_case(name: &str) -> String {
    let mut text = String::new();
    for character in name.chars() {
        if character.is_uppercase() && !text.is_empty() {
            text.push('_');
        }
        text.extend(character.to_lowercase());
    }
    text
}

#[sqlx::test]
async fn postgres_and_the_code_have_the_same_names(pool: PgPool) {
    use api::{
        decisions::{DecisionSubject, Topic},
        runs as wire,
    };
    let run_job = names!(Job: Plan, WriteChecks, TryChecks, Build, Check,
        Compare, Review, Combine, Land, LiveCheck);
    let api_job = {
        use wire::Job;
        names!(Job: Plan, WriteChecks, TryChecks, Build, Check, Compare,
            Review, Combine, Land, LiveCheck)
    };
    assert_eq!(run_job, api_job);
    assert_eq!(
        names!(DecisionSubject: Goal, MapChange, Merge, Access, Question, FailedCheck, Pause, Trust),
        names!(Topic: Goal, MapChange, Merge, Access, Question, FailedCheck, Pause, Trust),
    );
    for (name, expected) in [
        ("job", run_job),
        (
            "issue_state",
            names!(IssueState: Plan, Build, Prove, Ship, Closed),
        ),
        ("document_kind", names!(Kind: Goal, Description)),
        ("builder", names!(Builder: Factory, Claim)),
        ("purpose", names!(Purpose: Change, Revert)),
        ("place", names!(Place: Pod, Local, Core)),
        ("run_status", names!(Status: Asked, Started, Ended)),
        (
            "outcome",
            names!(Outcome: Passed, Failed, WrongCheck, Broken, Stopped),
        ),
        (
            "cause",
            names!(Cause: Lost, TimedOut, Refused, Unusable, BrokeOff),
        ),
        ("actor_kind", names!(Actor: Person, App)),
        ("role", names!(Role: Member, Admin)),
        ("system", names!(System: Github)),
        (
            "decision_subject",
            names!(DecisionSubject: Goal, MapChange, Merge, Access, Question, FailedCheck, Pause, Trust),
        ),
    ] {
        let sql = format!("select unnest(enum_range(null::{name}))::text");
        let found: Vec<String> = sqlx::query_scalar(AssertSqlSafe(sql))
            .fetch_all(&pool)
            .await
            .unwrap();
        assert_eq!(found, expected, "{name}");
    }
    let enums: i64 = sqlx::query_scalar("select count(*) from pg_type where typtype = 'e'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(enums, 13, "a new enum needs a line in this test");
}
