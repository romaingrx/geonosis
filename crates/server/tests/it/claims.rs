use kernel::{
    actors::Caller,
    authorization::Denied,
    ids::{AppId, PersonId, RunId},
    products::ProductName,
    runs::{Cause, Job, Moment, NotAccepted, Outcome},
    steps::{NotClaimed, Step},
};
use serde_json::json;
use server::{
    claims::{ClaimError, Claims},
    products::Product,
    runs::{HandInError, is_current},
};
use sqlx::{PgPool, types::Uuid};
use tokio::task::JoinSet;

use crate::{
    client::{enroll, key, member},
    history::{facts, newest},
    work::{Work, built, service},
};

const DAY: u64 = 86_400;

async fn ready(pool: PgPool) -> (Work, PersonId) {
    let bob = member(&pool, "bob").await;
    let mut work = Work::new(pool).await;
    work.until_claimable().await;
    (work, bob)
}

fn claims(pool: &PgPool, caller: Caller) -> Claims {
    service(pool, caller)
}

async fn take(work: &Work, person: PersonId) -> Result<RunId, ClaimError> {
    claims(&work.pool, Caller::Geo(person))
        .claim(&work.product, work.issue, work.main.clone(), work.now)
        .await
}

const fn is_taken(result: &Result<RunId, ClaimError>) -> bool {
    matches!(result, Err(ClaimError::NotClaimed(NotClaimed::Taken)))
}

const fn has_ended(result: &Result<(), HandInError>) -> bool {
    matches!(result, Err(HandInError::NotAccepted(NotAccepted::Ended)))
}

#[sqlx::test]
async fn one_of_many_workers_gets_the_issue(pool: PgPool) {
    let (work, bob) = ready(pool).await;
    let mut workers = JoinSet::new();
    for number in 0..16_u8 {
        let person = if number.is_multiple_of(2) {
            work.ada
        } else {
            bob
        };
        let claims = claims(&work.pool, Caller::Geo(person));
        let (product, main) = (work.product.clone(), work.main.clone());
        let (issue, now) = (work.issue, work.now);
        workers.spawn(async move { claims.claim(&product, issue, main, now).await });
    }
    let (won, lost): (Vec<_>, Vec<_>) = workers
        .join_all()
        .await
        .into_iter()
        .partition(Result::is_ok);
    assert_eq!((won.len(), lost.len()), (1, 15));
    assert!(lost.iter().all(is_taken), "{lost:?}");
}

#[sqlx::test]
async fn a_worker_that_lost_its_claim_can_write_nothing(pool: PgPool) {
    let (mut work, bob) = ready(pool.clone()).await;
    let lost = take(&work, work.ada).await.unwrap();

    // Before core has noticed, and before bob can claim.
    work.now = Moment(work.now.0.saturating_add(DAY));
    let late = work.hand_in(Caller::Geo(work.ada), lost, built(50)).await;
    assert!(has_ended(&late), "{late:?}");
    assert!(is_taken(&take(&work, bob).await));

    let end = Step::End(lost, Outcome::Broken(Cause::TimedOut));
    assert_eq!(work.step().await, end);
    let held = take(&work, bob).await.unwrap();
    let later = work.hand_in(Caller::Geo(work.ada), lost, built(50)).await;
    assert!(has_ended(&later), "{later:?}");
    let stolen = work.hand_in(Caller::Geo(work.ada), held, built(50)).await;
    assert!(matches!(
        stolen,
        Err(HandInError::NotAccepted(NotAccepted::NotYours))
    ));
    let ada = claims(&pool, Caller::Geo(work.ada));
    for run in [lost, held] {
        let renewed = ada.renew(&work.product, run, work.now).await;
        assert!(matches!(renewed, Err(ClaimError::NotHeld)));
    }

    work.hand_in(Caller::Geo(bob), held, built(51))
        .await
        .unwrap();
    let heads = "select count(*) from run where job = 'build' and output is not null";
    assert_eq!(work.number(heads).await, 1);
}

#[sqlx::test]
async fn a_result_and_the_end_of_its_claim_cannot_both_win(pool: PgPool) {
    let (mut work, _) = ready(pool.clone()).await;
    let owner = claims(&pool, Caller::Web(work.ada));
    for _ in 0..10_u8 {
        let run = take(&work, work.ada).await.unwrap();
        let (handed_in, released) = tokio::join!(
            work.hand_in(Caller::Geo(work.ada), run, built(50)),
            owner.release(&work.product, work.issue),
        );
        assert_ne!(handed_in.is_ok(), released.is_ok());
        if handed_in.is_ok() {
            work.issue = work.another_issue().await;
            work.until_claimable().await;
        }
    }
}

#[sqlx::test]
async fn each_command_keeps_the_claim_for_another_day(pool: PgPool) {
    let (mut work, _) = ready(pool.clone()).await;
    let ada = Caller::Geo(work.ada);
    let hers = claims(&pool, ada);
    let run = take(&work, work.ada).await.unwrap();
    let elsewhere = Product {
        name: ProductName::parse("another").unwrap(),
        ..work.product.clone()
    };
    let renewed = hers.renew(&elsewhere, run, work.now).await;
    assert!(matches!(renewed, Err(ClaimError::NotHeld)));
    work.now = Moment(work.now.0.saturating_add(DAY - 1));
    hers.renew(&work.product, run, work.now).await.unwrap();
    work.now = Moment(work.now.0.saturating_add(DAY - 1));
    assert!(is_current(&pool, run, work.now).await.unwrap());
    work.hand_in(ada, run, built(50)).await.unwrap();
    assert!(!is_current(&pool, run, work.now).await.unwrap());
}

#[sqlx::test]
async fn a_claim_is_given_back_by_its_holder_or_the_owner_of_the_issue(pool: PgPool) {
    let (work, bob) = ready(pool.clone()).await;
    let free = async |caller| {
        let claims = claims(&pool, caller);
        claims.release(&work.product, work.issue).await
    };
    take(&work, work.ada).await.unwrap();
    assert!(matches!(
        free(Caller::Geo(bob)).await,
        Err(ClaimError::NotAllowed(Denied::Refused))
    ));
    free(Caller::Geo(work.ada)).await.unwrap();
    for person in [work.ada, bob] {
        let again = free(Caller::Geo(person)).await;
        assert!(matches!(again, Err(ClaimError::NotHeld)), "{again:?}");
    }
    take(&work, bob).await.unwrap();
    free(Caller::Web(work.ada)).await.unwrap();
    take(&work, bob).await.unwrap();
}

#[sqlx::test]
async fn an_issue_that_is_not_planned_cannot_be_claimed(pool: PgPool) {
    let work = Work::new(pool).await;
    assert!(matches!(
        take(&work, work.ada).await,
        Err(ClaimError::NotClaimed(NotClaimed::NotReady))
    ));
}

#[sqlx::test]
async fn only_geo_takes_and_keeps_a_claim(pool: PgPool) {
    let (work, _) = ready(pool.clone()).await;
    let claim = take(&work, work.ada).await.unwrap();
    for caller in [Caller::Web(work.ada), Caller::Run(claim)] {
        let claims = claims(&pool, caller);
        let taken = claims.claim(&work.product, work.issue, work.main.clone(), work.now);
        let kept = claims.renew(&work.product, claim, work.now);
        for refused in [taken.await.map(drop), kept.await] {
            assert!(
                matches!(refused, Err(ClaimError::NotAllowed(Denied::Refused))),
                "{refused:?}"
            );
        }
    }
}

#[sqlx::test]
async fn geo_cannot_give_more_time_to_a_run_in_a_pod(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(|job| *job == Job::Plan).await;
    let owner = claims(&pool, Caller::Geo(work.ada));
    let renewed = owner.renew(&work.product, run, work.now).await;
    assert!(matches!(renewed, Err(ClaimError::NotHeld)));
}

#[sqlx::test]
async fn a_run_on_a_laptop_stays_with_the_person_who_claimed_it(pool: PgPool) {
    let (work, bob) = ready(pool.clone()).await;
    let run = take(&work, bob).await.unwrap();
    let worker = (
        Some(Uuid::from_u128(AppId::GEO.get())),
        Some(key(bob)),
        Some(Uuid::from_u128(run.get())),
    );
    let (app, person, _) = worker;
    // Before the run exists, only bob with `geo` can be named.
    assert_eq!(newest(&pool).await, (app, person, None));

    work.give_to(enroll(&pool, "carol").await).await;
    let theirs = claims(&pool, Caller::Geo(bob));
    theirs.renew(&work.product, run, work.now).await.unwrap();
    assert_eq!(newest(&pool).await, worker);
    work.hand_in(Caller::Geo(bob), run, built(50))
        .await
        .unwrap();
    assert_eq!(newest(&pool).await, worker);
}

#[sqlx::test]
async fn a_renewal_keeps_the_old_and_the_new_end(pool: PgPool) {
    let (mut work, _) = ready(pool.clone()).await;
    let run = take(&work, work.ada).await.unwrap();
    let subject = format!("run/{}", Uuid::from_u128(run.get()));
    let end = async || -> String {
        sqlx::query_scalar(
            "select to_char(expires_at at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')
            from run where id = $1",
        )
        .bind(Uuid::from_u128(run.get()))
        .fetch_one(&pool)
        .await
        .unwrap()
    };
    let from = end().await;
    work.now = Moment(work.now.0.saturating_add(60));
    claims(&pool, Caller::Geo(work.ada))
        .renew(&work.product, run, work.now)
        .await
        .unwrap();
    let to = end().await;
    assert_ne!(from, to);
    assert_eq!(
        facts(&pool, &subject).await.last().unwrap(),
        &(
            "run.renewed".to_owned(),
            json!({"expires_at": {"from": from, "to": to}})
        )
    );
}
