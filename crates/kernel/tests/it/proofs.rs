use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    proofs::{
        CheckKind, Fate, PlantedMistake, Trial, TriedCheck, Verdict, Weakness, check_outcome,
        weaknesses,
    },
    runs::{Cause, Outcome, Output},
};

use crate::factory::criterion;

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
