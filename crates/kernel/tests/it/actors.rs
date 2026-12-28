use kernel::{
    actors::{Actor, Caller, CannotAnswer},
    ids::{PersonId, RunId},
};

const ADA: PersonId = PersonId::new(1);

#[test]
fn only_a_person_on_the_web_page_can_answer() {
    assert_eq!(Caller::Web(ADA).answers(), Ok(ADA));
    assert_eq!(Caller::Geo(ADA).answers(), Err(CannotAnswer));
    assert_eq!(Caller::Run(RunId::new(1)).answers(), Err(CannotAnswer));
}

#[test]
fn the_history_tells_a_person_from_their_agent() {
    assert_eq!(Actor::from(Caller::Web(ADA)), Actor::Person(ADA));
    assert_eq!(Actor::from(Caller::Geo(ADA)), Actor::Geo(ADA));
}
