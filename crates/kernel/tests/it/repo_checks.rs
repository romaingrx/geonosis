//! An issue whose change is proven by the checks of its own repo.

#![expect(
    clippy::expect_used,
    clippy::unwrap_used,
    reason = "a missing value fails the test"
)]

use std::collections::BTreeSet;

use kernel::{
    approvals::Answer,
    gates::{Approval, Gap, Unapproved, gaps},
    issues::IssueState,
    proofs::proof,
    runs::{Job, Outcome, Output, Purpose, Role},
    steps::{Blame, Question, Setback, Step},
};

use crate::factory::{ADA, BOB, Factory, repo, version};

fn factory() -> Factory {
    Factory::new(&["geonosis"]).with_repo_checks()
}

const fn is_compare(job: &Job) -> bool {
    matches!(job, Job::Compare { .. })
}

const fn is_back(step: &Step) -> bool {
    matches!(step, Step::Back { .. })
}

/// What keeps an issue from landing when this is missing at its open gate.
fn gaps_after(state: IssueState, change: impl FnOnce(&mut Factory)) -> Vec<Gap> {
    let mut factory = factory().at_open_gate(state);
    change(&mut factory);
    gaps(&factory.issue, &factory.world.main)
}

fn unapproved(gaps: &[Gap]) -> Option<Approval> {
    match gaps {
        [Gap::Unapproved(Unapproved { approval, .. })] => Some(*approval),
        _ => None,
    }
}

#[test]
fn an_issue_closes_without_a_run_of_hidden_checks() {
    let mut factory = Factory::new(&["api", "web"]).with_repo_checks();
    factory.run_until(|step| *step == Step::Advance(IssueState::Closed));
    let launched = factory.launched.iter();
    let of_checks = launched.clone().filter(|job| {
        job.facts().is_secret && **job != Job::LiveCheck
            || job.checks().is_some()
            || job.facts().role == Some(Role::Checker)
    });
    assert_eq!(of_checks.count(), 0);
    assert_eq!(launched.filter(|job| is_compare(job)).count(), 1);
    let both = BTreeSet::from([repo("api"), repo("web")]);
    let landings = factory.landings();
    assert_eq!(landings.len(), 2);
    for landing in landings {
        assert_eq!(landing.checked_repos, both);
        assert!(is_compare(&factory.issue.run(landing.proof).unwrap().job));
    }
}

#[test]
fn nothing_lands_before_the_goal_is_approved() {
    for state in [IssueState::Plan, IssueState::Build, IssueState::Prove] {
        let gaps = gaps_after(state, |factory| {
            let goal = factory.issue.goal.as_mut().expect("it has a goal");
            goal.answers.clear();
        });
        assert_eq!(unapproved(&gaps), Some(Approval::Goal), "{state:?}");
    }
}

#[test]
fn nothing_lands_before_a_review_and_a_comparison_of_these_commits() {
    for wanted in [is_compare, |job: &Job| matches!(job, Job::Review { .. })] {
        let gaps = gaps_after(IssueState::Prove, |factory| {
            factory.issue.runs.retain(|run| !wanted(&run.job));
        });
        assert!(
            matches!(&*gaps, [Gap::Missing(job)] if wanted(job)),
            "{gaps:?}"
        );
    }
}

#[test]
fn a_map_change_that_nobody_approved_asks_its_owners() {
    // A guarded file is a change of the map like any other.
    let mut factory = factory();
    let found = Output::Map(Some(version("a guarded script changed")));
    factory.surprises.push((is_compare, Outcome::Passed(found)));
    let asked = factory.run_until(|step| matches!(step, Step::Ask(_)));
    assert_eq!(
        asked,
        Step::Ask(Question::Approve(Unapproved {
            approval: Approval::MapChange,
            version: version("a guarded script changed"),
            owners: BTreeSet::from([ADA, BOB]),
        }))
    );
}

#[test]
fn nothing_lands_before_the_merge_is_approved() {
    let mut factory = factory().at_open_gate(IssueState::Prove);
    factory.issue.state = IssueState::Ship;
    assert_eq!(
        unapproved(&gaps(&factory.issue, &factory.world.main)),
        Some(Approval::Merge)
    );
    factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
    for answered in &mut factory.issue.merge_answers {
        answered.answer = Answer::No;
    }
    assert!(is_back(&factory.next()));
}

#[test]
fn a_new_meaning_or_interface_is_planned_again() {
    let states = [IssueState::Plan, IssueState::Build, IssueState::Prove];
    for state in states {
        assert_eq!(gaps_after(state, Factory::change_meaning), [Gap::Outdated]);
        let gone = gaps_after(state, |factory| factory.issue.covers.clear());
        assert!(
            matches!(&*gone, [Gap::Outdated | Gap::NothingPlanned]),
            "{gone:?}"
        );
        let called_differently = gaps_after(state, |factory| {
            let goal = factory.issue.goal.as_mut().expect("it has a goal");
            goal.interface = version("another interface");
        });
        assert_eq!(called_differently, [Gap::Outdated]);
    }
    let mut factory = factory().at_open_gate(IssueState::Build);
    factory.change_meaning();
    let back = Step::Back {
        to: IssueState::Plan,
        blame: Blame::Nobody,
    };
    assert_eq!(factory.next(), back);
    factory.run_until(|step| *step == Step::Advance(IssueState::Closed));
    let plans = factory.launched.iter().filter(|job| **job == Job::Plan);
    assert_eq!(plans.count(), 2);
}

#[test]
fn a_map_that_is_not_true_goes_back_to_the_builder_without_a_question() {
    let mut factory = factory();
    factory.surprises.push((is_compare, Outcome::Failed));
    let back = factory.run_until(is_back);
    assert_eq!(
        back,
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Build
        }
    );
    assert_eq!(factory.asked, []);
    let compared = factory.issue.runs.iter().find(|run| is_compare(&run.job));
    let compared = compared.unwrap();
    assert_eq!(factory.issue.setbacks(), [Setback::Map(compared.id)]);
    // So the builder can read why.
    assert!(!compared.job.facts().is_secret);
}

#[test]
fn a_build_without_the_planned_map_change_is_told_so() {
    let mut factory = factory();
    let same = Outcome::Passed(Output::Map(None));
    factory.surprises.push((is_compare, same));
    factory.run_until(is_back);
    assert_eq!(factory.issue.setbacks(), [Setback::SameMap]);
}

#[test]
fn a_failed_required_check_goes_back_to_build() {
    let mut factory = factory();
    factory
        .surprises
        .push((|job| matches!(job, Job::Land(_)), Outcome::Failed));
    let back = factory.run_until(is_back);
    assert_eq!(
        back,
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Build
        }
    );
    assert!(!factory.issue.has_landed());
}

#[test]
fn a_change_that_comes_out_needs_no_required_checks() {
    let mut factory = factory();
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(is_back);
    let landings = factory.landings();
    let revert = landings.last().unwrap();
    assert_eq!(revert.purpose, Purpose::Revert);
    assert_eq!(revert.checked_repos, BTreeSet::new());
}

#[test]
fn a_comparison_proves_no_criterion() {
    let factory = factory().at_open_gate(IssueState::Prove);
    let found = proof(&factory.issue.runs, factory.issue.attempt).unwrap();
    assert_eq!(found.covers, None);
    assert_eq!(Some(found.change.clone()), factory.issue.built());
}
