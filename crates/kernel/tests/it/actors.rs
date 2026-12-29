use kernel::{
    actors::{Actor, By, Caller},
    ids::{AppId, PersonId, RunId},
};

const ADA: PersonId = PersonId::new(1);

#[test]
fn a_run_does_not_know_its_person() {
    let run = Caller::Run(RunId::new(1));
    assert_eq!(
        [Caller::Web(ADA), Caller::Geo(ADA), run].map(Caller::person),
        [Some(ADA), Some(ADA), None]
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
