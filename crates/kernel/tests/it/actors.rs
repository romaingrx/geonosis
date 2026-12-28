use kernel::{
    actors::{Actor, By, Caller, CannotAnswer},
    ids::{AppId, PersonId, RunId},
};

const ADA: PersonId = PersonId::new(1);

#[test]
fn only_a_person_on_the_web_page_can_answer() {
    assert_eq!(Caller::Web(ADA).answers(), Ok(ADA));
    assert_eq!(Caller::Geo(ADA).answers(), Err(CannotAnswer));
    assert_eq!(Caller::Run(RunId::new(1)).answers(), Err(CannotAnswer));
}

#[test]
fn a_run_has_no_person_and_only_geo_is_on_their_machine() {
    let run = Caller::Run(RunId::new(1));
    assert_eq!(
        [Caller::Web(ADA), Caller::Geo(ADA), run].map(Caller::person),
        [Some(ADA), Some(ADA), None]
    );
    assert_eq!(
        [Caller::Web(ADA), Caller::Geo(ADA), run].map(Caller::local),
        [None, Some(ADA), None]
    );
}

#[test]
fn the_history_tells_a_person_from_their_agent() {
    assert_eq!(By::from(Caller::Web(ADA)), By::Own(Actor::Person(ADA)));
    let agent = By::For {
        app: AppId::GEO,
        person: ADA,
    };
    assert_eq!(By::from(Caller::Geo(ADA)), agent);
    let run = RunId::new(1);
    assert_eq!(By::from(Caller::Run(run)), By::Run(run));
}
