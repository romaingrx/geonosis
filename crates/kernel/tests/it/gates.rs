use std::collections::BTreeSet;

use kernel::{
    approvals::Owners,
    gates::{Approval, Gap, Unapproved, gaps},
    ids::{IssueId, PersonId},
    issues::{Issue, IssueState},
    runs::{Cause, Intent, Job, Outcome, Output, Purpose, Status},
};

use crate::factory::{ADA, BOB, Factory, commit, criterion, repo, version};

/// Closes the open gate of a state with one change, and returns what is missing.
fn gaps_after(state: IssueState, change: impl FnOnce(&mut Factory)) -> Vec<Gap> {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(state);
    assert_eq!(gaps(&factory.issue, &factory.world.main), []);
    change(&mut factory);
    gaps(&factory.issue, &factory.world.main)
}

fn forget(issue: &mut Issue, job: impl Fn(&Job) -> bool) {
    issue.runs.retain(|run| !job(&run.job));
}

fn end_all(issue: &mut Issue, job: impl Fn(&Job) -> bool, outcome: &Outcome) {
    for run in issue.runs.iter_mut().filter(|run| job(&run.job)) {
        run.status = Status::Ended(outcome.clone());
    }
}

/// Takes one finished job away and expects exactly that job to be missing.
fn assert_needed(state: IssueState, wanted: impl Fn(&Job) -> bool) {
    let gaps = gaps_after(state, |factory| forget(&mut factory.issue, &wanted));
    assert!(
        matches!(&*gaps, [Gap::Missing(job)] if wanted(job)),
        "{gaps:?}"
    );
}

#[test]
fn plan_names_what_is_missing() {
    let blocked = gaps_after(IssueState::Plan, |factory| {
        factory.issue.blocked_by.insert(IssueId::new(7));
        // It can be too early to plan more than that.
        factory.issue.covers.clear();
    });
    assert_eq!(blocked, [Gap::Blocked(BTreeSet::from([IssueId::new(7)]))]);

    let empty = gaps_after(IssueState::Plan, |factory| factory.issue.covers.clear());
    assert_eq!(empty, [Gap::NothingPlanned]);
    let nowhere = gaps_after(IssueState::Plan, |factory| factory.issue.repos.clear());
    assert_eq!(nowhere, [Gap::NothingPlanned]);

    assert_needed(IssueState::Plan, |job| *job == Job::Plan);
    assert_needed(IssueState::Plan, |job| {
        matches!(job, Job::WriteChecks { .. })
    });
    assert_needed(IssueState::Plan, |job| matches!(job, Job::TryChecks { .. }));
    assert_needed(IssueState::Plan, |job| *job == Job::TryAccess);
}

#[test]
fn plan_needs_a_yes_to_the_goal_and_from_each_owner_of_the_map() {
    let new_goal = gaps_after(IssueState::Plan, |factory| {
        let goal = factory.issue.goal.as_mut().expect("it has a goal");
        goal.version = version("a goal that means something else");
    });
    assert_eq!(
        new_goal,
        [Gap::Unapproved(Unapproved {
            approval: Approval::Goal,
            version: version("a goal that means something else"),
            owners: BTreeSet::from([ADA]),
        })]
    );

    let gaps = gaps_after(IssueState::Plan, |factory| {
        factory
            .issue
            .map
            .answers
            .retain(|answered| answered.owner == ADA);
    });
    assert_eq!(
        gaps,
        [Gap::Unapproved(Unapproved {
            approval: Approval::MapChange,
            version: version("map"),
            owners: BTreeSet::from([BOB]),
        })]
    );
}

#[test]
fn build_needs_a_finished_build() {
    assert_needed(IssueState::Build, |job| matches!(job, Job::Build { .. }));
}

#[test]
fn prove_needs_a_check_and_a_review_of_this_change() {
    assert_needed(IssueState::Prove, |job| matches!(job, Job::Check { .. }));
    assert_needed(IssueState::Prove, |job| matches!(job, Job::Review { .. }));

    let gaps = gaps_after(IssueState::Prove, |factory| {
        let other = Output::Built([(repo("poggle"), commit(9))].into());
        end_all(
            &mut factory.issue,
            |job| matches!(job, Job::Build { .. }),
            &Outcome::Passed(other),
        );
    });
    assert!(
        matches!(
            *gaps,
            [
                Gap::Missing(Job::Check { .. }),
                Gap::Missing(Job::Review { .. })
            ]
        ),
        "{gaps:?}"
    );
}

#[test]
fn prove_compares_the_map_in_the_code_with_the_approved_one() {
    let found = |map: Option<&str>| {
        let map = map.map(version);
        gaps_after(IssueState::Prove, |factory| {
            let is_check = |job: &Job| matches!(job, Job::Check { .. });
            end_all(
                &mut factory.issue,
                is_check,
                &Outcome::Passed(Output::Map(map)),
            );
        })
    };
    assert_eq!(found(Some("map")), []);
    assert!(matches!(*found(None), [Gap::MapUnchanged(_)]));
    assert_eq!(
        found(Some("another map")),
        [Gap::Unapproved(Unapproved {
            approval: Approval::MapChange,
            version: version("another map"),
            owners: BTreeSet::from([ADA, BOB]),
        })]
    );
}

#[test]
fn ship_needs_each_part_of_the_way_out() {
    assert_needed(IssueState::Ship, |job| *job == Job::LiveCheck);

    let unpublished = gaps_after(IssueState::Ship, |factory| {
        forget(
            &mut factory.issue,
            |job| matches!(job, Job::Land(landing) if landing.purpose == Purpose::Publish),
        );
    });
    assert!(
        matches!(
            *unpublished,
            [Gap::Missing(Job::Combine {
                intent: Intent::Publish,
                ..
            })]
        ),
        "{unpublished:?}"
    );

    let unapproved = gaps_after(IssueState::Ship, |factory| {
        forget(&mut factory.issue, |job| {
            matches!(job, Job::Combine { .. } | Job::Land(_) | Job::LiveCheck)
        });
        factory.issue.merge_answers.clear();
    });
    assert!(
        matches!(
            *unapproved,
            [Gap::Unapproved(Unapproved {
                approval: Approval::Merge,
                ..
            })]
        ),
        "{unapproved:?}"
    );
}

#[test]
fn ship_waits_for_main() {
    let landing = |change: fn(&mut Factory)| {
        gaps_after(IssueState::Ship, |factory| {
            forget(&mut factory.issue, |job| {
                matches!(job, Job::Combine { .. } | Job::Land(_) | Job::LiveCheck)
            });
            change(factory);
        })
    };
    assert_eq!(
        landing(|factory| {
            factory.world.main.busy.insert(repo("poggle"));
        }),
        [Gap::Busy(repo("poggle"))]
    );
    assert_eq!(
        landing(|factory| factory.world.main.commits.clear()),
        [Gap::UnknownMain(repo("poggle"))]
    );
}

#[test]
fn a_product_that_runs_nowhere_needs_no_live_check() {
    let gaps = gaps_after(IssueState::Ship, |factory| {
        forget(&mut factory.issue, |job| matches!(job, Job::LiveCheck));
        factory.issue.deployed = false;
    });
    assert_eq!(gaps, []);
}

#[test]
fn a_new_meaning_makes_the_checks_outdated() {
    for state in [IssueState::Build, IssueState::Prove] {
        let gaps = gaps_after(state, |factory| {
            factory.issue.covers = BTreeSet::from([criterion("sums", 2)]);
        });
        assert_eq!(gaps, [Gap::Outdated]);
    }
}

#[test]
fn a_third_broken_run_needs_a_person() {
    let broken = |times: usize| {
        gaps_after(IssueState::Plan, |factory| {
            forget(&mut factory.issue, |job| matches!(job, Job::TryAccess));
            for _ in 0..times {
                factory.save(Job::TryAccess);
            }
            end_all(
                &mut factory.issue,
                |job| *job == Job::TryAccess,
                &Outcome::Broken(Cause::Lost),
            );
        })
    };
    assert_eq!(broken(2), [Gap::Missing(Job::TryAccess)]);
    assert!(matches!(*broken(3), [Gap::Stuck(_)]));
}

#[test]
fn a_person_can_let_a_broken_run_try_again() {
    let gaps = gaps_after(IssueState::Plan, |factory| {
        for run in &mut factory.issue.runs {
            if run.job == Job::TryAccess {
                run.status = Status::Ended(Outcome::Failed);
                factory.issue.retried.insert(run.id);
            }
        }
    });
    assert_eq!(gaps, [Gap::Missing(Job::TryAccess)]);
}

#[test]
fn a_new_owner_of_a_touched_part_has_to_say_yes_too() {
    let gaps = gaps_after(IssueState::Prove, |factory| {
        factory.issue.map.owners = Owners::new(ADA, [BOB, PersonId::new(3)]);
    });
    assert!(matches!(
        &*gaps,
        [Gap::Unapproved(Unapproved { owners, .. })] if owners.len() == 1
    ));
}
