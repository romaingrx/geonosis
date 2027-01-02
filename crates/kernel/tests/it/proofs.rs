use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    issues::IssueState,
    proofs::{
        CheckKind, Fate, PlantedMistake, Proof, Trial, TriedCheck, Verdict, Weakness,
        check_outcome, proof, weaknesses,
    },
    runs::{Cause, Intent, Job, Outcome, Output, Status},
    steps::{Question, Step},
};

use crate::factory::{Factory, criterion};

fn check(kind: CheckKind, on_main: Verdict, on_stub: Verdict) -> TriedCheck {
    TriedCheck {
        name: "adds".to_owned(),
        proves: BTreeSet::from([criterion("sums", 1)]),
        kind,
        on_main,
        on_stub,
    }
}

fn found(checks: Vec<TriedCheck>, fates: Vec<Fate>) -> Vec<Weakness> {
    let mistakes = fates
        .into_iter()
        .map(|fate| PlantedMistake {
            name: "minus".to_owned(),
            fate,
        })
        .collect();
    weaknesses(
        &BTreeSet::from([criterion("sums", 1)]),
        &Trial { checks, mistakes },
    )
}

const NAME: fn() -> String = || "adds".to_owned();

#[test]
fn a_new_check_fails_without_the_feature() {
    use Verdict::{Broken, Failed, Passed};
    let new = |on_main, on_stub| found(vec![check(CheckKind::New, on_main, on_stub)], vec![]);
    assert_eq!(new(Failed, Failed), []);
    assert_eq!(
        new(Passed, Failed),
        [Weakness::PassesWithoutFeature(NAME())]
    );
    assert_eq!(new(Failed, Passed), [Weakness::PassesWithStub(NAME())]);
    assert_eq!(new(Broken, Failed), [Weakness::Broken(NAME())]);
}

#[test]
fn a_guard_passes_from_the_start() {
    use Verdict::{Failed, Passed};
    let guard = |on_main| found(vec![check(CheckKind::Guard, on_main, Passed)], vec![]);
    assert_eq!(guard(Passed), []);
    assert_eq!(guard(Failed), [Weakness::GuardFails(NAME())]);
}

#[test]
fn everything_covered_needs_a_check() {
    assert_eq!(
        found(vec![], vec![]),
        [Weakness::Unproven(criterion("sums", 1))]
    );
}

#[test]
fn a_planted_mistake_is_caught_or_explained() {
    let with = |fate| {
        let good = check(CheckKind::New, Verdict::Failed, Verdict::Failed);
        found(vec![good], vec![fate])
    };
    assert_eq!(with(Fate::CaughtBy(NAME())), []);
    assert_eq!(with(Fate::Accepted("It only renames".to_owned())), []);
    for fate in [
        Fate::Missed,
        Fate::Accepted(" ".to_owned()),
        Fate::CaughtBy("no such check".to_owned()),
    ] {
        assert_eq!(with(fate), [Weakness::MissedMistake("minus".to_owned())]);
    }
}

#[test]
fn a_trial_passes_when_nothing_is_weak() {
    let covers = BTreeSet::from([criterion("sums", 1)]);
    let trial = |on_main| Trial {
        checks: vec![check(CheckKind::New, on_main, Verdict::Failed)],
        mistakes: vec![],
    };
    assert_eq!(
        trial(Verdict::Failed).outcome(&covers),
        Outcome::Passed(Output::Nothing)
    );
    assert_eq!(trial(Verdict::Passed).outcome(&covers), Outcome::Failed);
}

#[test]
fn a_check_run_passes_only_with_a_pass_from_each_check() {
    use Verdict::{Broken, Failed, Passed};
    let written = BTreeSet::from(["adds".to_owned(), "folds".to_owned()]);
    let end = |results: &[(&str, Verdict)]| {
        let results = results
            .iter()
            .map(|(name, found)| ((*name).to_owned(), *found))
            .collect();
        check_outcome(&written, &results, None)
    };
    assert_eq!(
        end(&[("adds", Passed), ("folds", Passed)]),
        Outcome::Passed(Output::Map(None))
    );
    assert_eq!(end(&[("adds", Passed), ("folds", Failed)]), Outcome::Failed);
    let unusable = Outcome::Broken(Cause::Unusable);
    assert_eq!(end(&[("adds", Passed), ("folds", Broken)]), unusable);
    assert_eq!(end(&[("adds", Passed)]), unusable);
    assert_eq!(
        end(&[("adds", Passed), ("folds", Passed), ("more", Passed)]),
        unusable
    );
    assert_eq!(
        check_outcome(&BTreeSet::new(), &BTreeMap::new(), None),
        unusable
    );
}

fn proven(factory: &Factory) -> Option<Proof<'_>> {
    proof(&factory.issue.runs, factory.issue.attempt)
}

const fn is_check(job: &Job) -> bool {
    matches!(job, Job::Check { .. })
}

#[test]
fn the_hidden_checks_prove_what_they_were_written_for() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    let found = proven(&factory).unwrap();
    assert_eq!(found.covers, Some(&BTreeSet::from([criterion("sums", 1)])));
    assert_eq!(Some(found.change.clone()), factory.issue.built());

    // A new meaning does not change what was proven.
    factory.issue.covers = BTreeSet::from([criterion("sums", 2)]);
    assert_eq!(
        proven(&factory).unwrap().covers,
        Some(&BTreeSet::from([criterion("sums", 1)]))
    );
}

#[test]
fn nothing_is_proven_before_the_newest_commits_pass() {
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| matches!(step, Step::Start(job) if is_check(job)));
    assert_eq!(proven(&factory), None);

    let proved = factory.at_open_gate(IssueState::Prove);
    let mut later = proved.clone();
    later.issue.attempt = later.issue.attempt.saturating_add(1);
    assert_eq!(proven(&later), None);

    let mut rebuilt = proved;
    let base = rebuilt.world.main.commits.clone();
    rebuilt.save(Job::Build {
        start: base.clone(),
        base,
    });
    assert_eq!(proven(&rebuilt), None);
}

#[test]
fn a_failed_check_proves_nothing() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises.push((is_check, Outcome::Failed));
    factory.run_until(|step| matches!(step, Step::Ask(Question::WhoWasWrong(_))));
    assert_eq!(proven(&factory), None);
}

#[test]
fn a_landed_change_keeps_the_proof_of_the_whole_change() {
    let factory = Factory::new(&["poggle", "web"]).at_open_gate(IssueState::Ship);
    let found = proven(&factory).unwrap();
    assert!(
        found
            .change
            .head()
            .keys()
            .eq(&BTreeSet::from_iter(factory.issue.repos.clone()))
    );
    let run = factory.issue.run(found.run).unwrap();
    let planned = factory.issue.map.planned.clone();
    assert_eq!(
        run.status,
        Status::Ended(Outcome::Passed(Output::Map(planned)))
    );
}

#[test]
fn a_change_that_comes_out_is_not_proven() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    let step = factory.run_until(|step| {
        matches!(
            step,
            Step::Start(Job::Combine {
                intent: Intent::Revert { .. },
                ..
            })
        )
    });
    assert!(proven(&factory).is_some());
    factory.carry_out(step);
    assert_eq!(proven(&factory), None);
}
