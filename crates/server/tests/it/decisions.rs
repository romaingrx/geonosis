use kernel::{
    actors::Caller,
    approvals::Version,
    runs::{Job, Outcome},
    steps::Step,
};
use server::{
    decisions::{Choice, DecisionError, Decisions, NewAnswer},
    people,
};
use sqlx::PgPool;

use crate::{
    client::member,
    work::{Work, reason, service},
};

fn new(version: &Version, choice: &str) -> NewAnswer {
    NewAnswer {
        version: version.clone(),
        choice: Choice::new(choice),
        reason: reason("Good"),
    }
}

#[sqlx::test]
async fn only_a_person_answers_what_they_read(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    // The issue has a goal once it is planned, and then core asks for a yes to it.
    loop {
        let step = work.take().await.unwrap();
        if matches!(step, Step::Ask(_)) {
            break;
        }
        work.follow(&step).await;
    }
    let (id, NewAnswer { version, .. }) = work.open_decisions().await.remove(0);
    let say = async |caller, new: NewAnswer| {
        let decisions: Decisions = service(&pool, caller);
        decisions.answer(id, &new).await
    };
    let bob = member(&pool, "bob").await;
    let refused = say(Caller::Web(bob), new(&version, "yes")).await;
    assert!(matches!(refused, Err(DecisionError::NotAllowed(_))));
    people::make_admin(&pool, bob).await.unwrap();
    let bob = Caller::Web(bob);

    let agent = say(Caller::Geo(work.ada), new(&version, "yes")).await;
    assert!(matches!(agent, Err(DecisionError::NotAllowed(_))));
    let other = say(bob, new(&Version::new("another".to_owned()), "yes")).await;
    assert!(matches!(other, Err(DecisionError::Outdated)));
    let unknown = say(bob, new(&version, "maybe")).await;
    assert!(matches!(unknown, Err(DecisionError::UnknownOption(_))));
    // An admin can answer while ada is away, and only once.
    say(bob, new(&version, "yes")).await.unwrap();
    let again = say(bob, new(&version, "no")).await;
    assert!(matches!(again, Err(DecisionError::Outdated)));
}

#[sqlx::test]
async fn a_question_is_asked_once_and_its_answer_tries_again(pool: PgPool) {
    let mut work = Work::new(pool).await;
    for _ in 0..3_u8 {
        let lost = work.until_running(|job| *job == Job::Plan).await;
        work.seen.remove(&lost);
        assert!(matches!(
            work.step().await,
            Step::End(_, Outcome::Broken(_))
        ));
    }
    assert!(matches!(work.take().await.unwrap(), Step::Ask(_)));
    assert_eq!(work.take().await.unwrap(), Step::Wait);
    assert_eq!(work.open_decisions().await.len(), 1);
    work.say_yes().await;
    assert_eq!(work.step().await, Step::Start(Job::Plan));
}
