use std::collections::BTreeSet;

use kernel::{
    approvals::{Answer, Answered},
    gates::{Approval, Gap, Unapproved},
    ids::{PersonId, RunId},
    issues::{Builder, Fault, IssueState, OwnerAccess},
    repos::{Change, Commits, Difference, Edit},
    runs::{Cause, Intent, Job, Landing, Moment, Outcome, Output, Place, Purpose, Run, Status},
    steps::{Blame, NotClaimed, Question, Seen, Setback, Step, can_be_dropped, claim},
};

use crate::factory::{
    ADA, BOB, Factory, Surprise, commit, criterion, lost, part, repo, version, yes,
};

const fn is_back(step: &Step) -> bool {
    matches!(step, Step::Back { .. })
}

const fn is_help(step: &Step) -> bool {
    matches!(step, Step::Ask(Question::Help(_)))
}

const fn is_build(job: &Job) -> bool {
    matches!(job, Job::Build { .. })
}

const fn is_start_of_build(step: &Step) -> bool {
    matches!(step, Step::Start(Job::Build { .. }))
}

const fn is_who_was_wrong(step: &Step) -> bool {
    matches!(step, Step::Ask(Question::WhoWasWrong(_)))
}

const fn is_check(job: &Job) -> bool {
    matches!(job, Job::Check { .. })
}

fn is_landing(job: &Job, purpose: Purpose) -> bool {
    matches!(job, Job::Land(landing) if landing.purpose == purpose)
}

fn closed(factory: &mut Factory) {
    factory.run_until(|step| *step == Step::Advance(IssueState::Closed));
    let last = factory.next();
    factory.carry_out(last);
    factory.world.seen.clear();
    assert_eq!(factory.next(), Step::Wait);
}

/// A landing is saved, and nobody sent it yet.
fn with_saved_landing() -> Factory {
    let mut factory = Factory::new(&["poggle"]);
    let landing = factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
    factory.carry_out(landing);
    factory
}

/// The code host knows the landing, and core did not note that yet.
fn with_sent_landing() -> Factory {
    let mut factory = with_saved_landing();
    let launch = factory.run_until(|step| matches!(step, Step::Launch(_)));
    factory.carry_out(launch);
    factory
}

#[test]
fn an_issue_goes_from_plan_to_closed() {
    let mut factory = Factory::new(&["poggle"]);
    closed(&mut factory);

    let landed: Vec<_> = factory
        .landings()
        .iter()
        .map(|landing| landing.purpose)
        .collect();
    assert_eq!(landed, [Purpose::Change]);
    assert!(matches!(
        factory.asked[..],
        [Question::Approve(Unapproved {
            approval: Approval::Merge,
            ..
        })]
    ));
}

#[test]
fn nothing_else_runs_before_a_build() {
    let factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Plan);
    assert!(matches!(
        factory.launched[..],
        [Job::Plan, Job::WriteChecks { .. }, Job::TryChecks { .. }]
    ));
}

#[test]
fn nothing_starts_twice_when_core_stops_after_any_step() {
    let mut factory = Factory::new(&["poggle"]);
    for _ in 0..500_u16 {
        let step = factory.next();
        assert_eq!(factory.next(), step);
        if factory.issue.state == IssueState::Closed {
            break;
        }
        // Core started the run and stopped before it saved anything.
        if let Step::Launch(launch) = &step {
            let run = launch.run();
            factory.carry_out(step);
            assert_eq!(factory.next(), Step::MarkStarted(run));
        } else {
            factory.carry_out(step);
        }
    }
    assert_eq!(factory.issue.state, IssueState::Closed);
    assert_eq!(factory.launched.len(), factory.issue.runs.len());
}

fn checks(factory: &Factory) -> usize {
    let launched = factory.launched.iter();
    launched.filter(|job| is_check(job)).count()
}

#[test]
fn the_parts_land_in_order_as_they_were_checked() {
    let mut factory = Factory::new(&["api", "web", "api"]);
    closed(&mut factory);
    let built = factory.issue.built().unwrap();
    let landed: Vec<_> = factory
        .landings()
        .into_iter()
        .map(|landing| part(landing.repo, landing.head))
        .collect();
    assert_eq!(landed, built.parts);
    assert_eq!(factory.world.main.commits, built.head());
    assert_eq!(checks(&factory), 1, "only the change itself moved main");
    let merges = factory.asked.iter().filter(|question| {
        matches!(question, Question::Approve(wanted) if wanted.approval == Approval::Merge)
    });
    assert_eq!(merges.count(), 1, "one yes covers all parts");
}

#[test]
fn the_parts_that_are_left_are_made_and_checked_again_when_another_issue_lands() {
    let mut factory = Factory::new(&["api", "api", "web"]);
    land_first(&mut factory);
    factory.move_main(repo("api"));
    let moved = factory.world.main.commits.clone();
    closed(&mut factory);
    let landings = factory.landings();
    let repos: Vec<_> = landings.iter().map(|landing| &landing.repo).collect();
    assert_eq!(repos, [&repo("api"), &repo("api"), &repo("web")]);
    assert_eq!(moved.get(&repo("api")), Some(&landings[1].base));
    assert_eq!(landings[1].proof, landings[2].proof);
    assert_eq!(checks(&factory), 2);
}

/// Stops when the first part is on main and core knows it.
fn land_first(factory: &mut Factory) {
    let landed =
        factory.run_until(|step| matches!(step, Step::End(_, Outcome::Passed(Output::Landed(_)))));
    factory.carry_out(landed);
}

#[test]
fn a_change_is_checked_again_when_main_moved() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.move_main(repo("poggle"));
    let moved = factory.world.main.commits.clone();
    closed(&mut factory);
    let landing = factory.landings().remove(0);
    assert_eq!(moved.get(&landing.repo), Some(&landing.base));
    assert_eq!(factory.asked.len(), 1, "a clean combine needs no new yes");
}

#[test]
fn a_change_that_was_built_on_the_newest_main_lands_as_it_is() {
    let factory = with_sent_landing();
    let landing = factory.landings().remove(0);
    let built = factory.issue.built().unwrap();
    assert_eq!(built.head().get(&landing.repo), Some(&landing.head));
}

#[test]
fn a_landing_is_not_sent_when_main_moved_after_it_was_saved() {
    let mut factory = with_saved_landing();
    factory.move_main(repo("poggle"));
    assert!(matches!(factory.next(), Step::End(_, Outcome::Stopped)));
}

#[test]
fn a_yes_that_is_taken_back_stops_a_merge_that_nobody_sent_yet() {
    let takes_back: [fn(&mut Factory); 5] = [
        |factory| {
            let goal = factory.issue.goal.as_mut().expect("it has a goal");
            goal.answers.clear();
        },
        |factory| {
            for answered in &mut factory.issue.merge_answers {
                answered.answer = Answer::No;
            }
        },
        |factory| factory.issue.map.answers.clear(),
        |factory| factory.issue.covers = BTreeSet::from([criterion("sums", 2)]),
        |factory| factory.issue.owner = PersonId::new(3),
    ];
    for take_back in takes_back {
        let mut factory = with_saved_landing();
        factory.issue.paused = true;
        assert_eq!(factory.next(), Step::Wait);
        take_back(&mut factory);
        factory.issue.paused = false;
        assert!(matches!(factory.next(), Step::End(_, Outcome::Stopped)));
    }
}

#[test]
fn a_landing_waits_while_nobody_knows_where_main_is() {
    let mut factory = with_saved_landing();
    factory.world.main.commits.clear();
    assert_eq!(factory.next(), Step::Wait);
}

#[test]
fn a_failed_review_goes_back_while_the_check_still_runs() {
    let is_review = |job: &Job| matches!(job, Job::Review { .. });
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| *step == Step::Advance(IssueState::Prove));
    factory.issue.state = IssueState::Prove;
    factory.run_until(|step| *step == Step::Wait);
    let review = factory.issue.runs.iter().find(|run| is_review(&run.job));
    let id = review.unwrap().id;
    let failed = Seen::Finished(Outcome::Failed);
    factory.world.seen.insert(id, failed);
    let started = factory.launched.len();
    factory.run_until(is_back);
    assert_eq!(factory.launched.len(), started);
}

#[test]
fn nothing_goes_back_while_the_change_is_on_main() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    let is_combine: fn(&Job) -> bool = |job| matches!(job, Job::Combine { .. });
    factory.surprises.push((is_combine, Outcome::Failed));
    let step = factory.run_until(|step| is_help(step) || is_back(step));
    let Step::Ask(Question::Help(Gap::Failed(revert))) = step else {
        panic!("{step:?}");
    };
    assert!(!can_be_dropped(&factory.issue));

    factory.issue.retried.insert(revert);
    factory.run_until(is_back);
    assert!(can_be_dropped(&factory.issue));
}

#[test]
fn a_change_in_the_parts_of_two_people_needs_both_to_merge() {
    let mut factory = Factory::new(&["poggle"]);
    factory.issue.map.planned = None;
    factory.issue.map.answers.clear();
    let step = factory.run_until(|step| matches!(step, Step::Ask(_)));
    assert!(matches!(
        step,
        Step::Ask(Question::Approve(Unapproved { approval: Approval::Merge, owners, .. }))
            if owners == BTreeSet::from([ADA, BOB])
    ));
}

#[test]
fn weak_checks_are_written_again() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| matches!(job, Job::TryChecks { .. }), Outcome::Failed));
    closed(&mut factory);
    let written = factory
        .launched
        .iter()
        .filter(|job| matches!(job, Job::WriteChecks { .. }))
        .count();
    assert_eq!((written, factory.issue.failures), (2, 0));
}

#[test]
fn a_part_comes_out_while_paused_even_when_main_moves() {
    let is_revert = |step: &Step| {
        matches!(
            step,
            Step::Start(Job::Combine {
                intent: Intent::Revert { .. },
                ..
            })
        )
    };
    let mut factory = Factory::new(&["api", "web"]);
    land_first(&mut factory);
    factory.move_main(repo("web"));
    factory.surprises.push((is_check, Outcome::Failed));
    let revert = factory.run_until(is_revert);
    factory.carry_out(revert);
    factory.issue.paused = true;
    factory.move_main(repo("web"));
    factory.run_until(is_revert);
}

#[test]
fn a_landing_that_github_knows_is_never_given_up() {
    let mut factory = with_sent_landing();
    let started = factory.next();
    factory.carry_out(started);
    factory.world.now = Moment(5000);
    factory.issue.undecided = true;
    assert!(!can_be_dropped(&factory.issue));
    let removed = factory.run_until(|step| !matches!(step, Step::Remove(_)));
    assert_eq!(removed, Step::Wait);
}

#[test]
fn a_red_live_check_takes_the_change_out_even_when_paused() {
    let mut factory = Factory::new(&["api", "web"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    factory.issue.paused = true;
    factory.run_until(|step| {
        // Nothing is left but to wait for the pause to end.
        *step == Step::Wait
    });
    while factory.landings().len() < 4 {
        let step = factory.next();
        factory.carry_out(step);
    }
    let live_check = factory
        .issue
        .runs
        .iter()
        .find(|run| run.job == Job::LiveCheck)
        .map(|run| run.id);
    let reverts: Vec<_> = factory
        .landings()
        .into_iter()
        .filter(|landing| landing.purpose == Purpose::Revert)
        .map(|landing| (landing.repo, Some(landing.proof)))
        .collect();
    assert_eq!(
        reverts,
        [(repo("web"), live_check), (repo("api"), live_check)]
    );

    factory.issue.paused = false;
    assert_eq!(
        factory.run_until(is_back),
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Build
        }
    );
    closed(&mut factory);
}

#[test]
fn a_part_that_landed_comes_out_when_the_rest_fails() {
    let mut factory = Factory::new(&["api", "web"]);
    land_first(&mut factory);
    factory.move_main(repo("web"));
    factory.surprises.push((is_check, Outcome::Failed));
    factory.run_until(is_back);
    let landed: Vec<_> = factory
        .landings()
        .into_iter()
        .map(|landing| (landing.purpose, landing.repo))
        .collect();
    assert_eq!(
        landed,
        [
            (Purpose::Change, repo("api")),
            (Purpose::Revert, repo("api"))
        ]
    );
}

#[test]
fn a_wrong_check_goes_back_to_plan_and_counts_no_failure() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises.push((is_check, Outcome::Failed));
    factory.fault = Fault::Checks;
    let back = factory.run_until(is_back);
    assert_eq!(
        back,
        Step::Back {
            to: IssueState::Plan,
            blame: Blame::Nobody
        }
    );
    closed(&mut factory);
    assert_eq!(factory.issue.failures, 0);
}

#[test]
fn a_check_that_finds_itself_wrong_goes_back_to_plan_without_a_question() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises.push((is_check, Outcome::WrongCheck));
    assert_eq!(
        factory.run_until(|step| is_back(step) || is_who_was_wrong(step)),
        Step::Back {
            to: IssueState::Plan,
            blame: Blame::Nobody
        }
    );
}

#[test]
fn after_a_failed_check_nothing_goes_on_until_the_owner_answers() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_review, Outcome::Failed), (is_check, Outcome::Failed)];
    let question = factory.run_until(|step| is_who_was_wrong(step) || is_back(step));
    assert!(is_who_was_wrong(&question), "{question:?}");

    factory.issue.undecided = true;
    factory.world.seen.clear();
    assert_eq!(factory.next(), Step::Wait);

    factory.issue.undecided = false;
    factory.move_main(repo("poggle"));
    factory.carry_out(question);
    let back = factory.run_until(is_back);
    factory.carry_out(back);
    assert_eq!(factory.issue.failures, 1);

    factory.surprises.push((is_check, Outcome::Failed));
    let step = factory.run_until(|step| is_who_was_wrong(step) || is_back(step));
    assert!(is_who_was_wrong(&step), "an old answer decided: {step:?}");
}

/// Main moved while a check ran, so a newer one let the change land. Then the old one fails.
fn fail_an_older_check(factory: &mut Factory) -> RunId {
    let runs = &mut factory.issue.runs;
    let older = RunId::new(900);
    let newer = runs.iter().find(|run| is_check(&run.job)).cloned();
    runs.splice(
        ..0,
        newer.map(|run| Run {
            id: older,
            status: Status::Ended(Outcome::Failed),
            ..run
        }),
    );
    older
}

#[test]
fn a_landing_that_nobody_sent_stops_when_an_older_check_fails() {
    let mut factory = with_saved_landing();
    let landing = factory.issue.runs.last().unwrap().id;
    let older = fail_an_older_check(&mut factory);
    assert_eq!(factory.next(), Step::End(landing, Outcome::Stopped));
    factory.run_until(|step| *step == Step::Ask(Question::WhoWasWrong(older)));
}

#[test]
fn a_question_waits_for_a_landing_that_was_sent() {
    let mut factory = with_sent_landing();
    fail_an_older_check(&mut factory);
    factory.run_until(|step| *step == Step::Wait);
    closed(&mut factory);
    assert!(
        !factory
            .asked
            .iter()
            .any(|one| matches!(one, Question::WhoWasWrong(_)))
    );
}

#[test]
fn a_pod_that_nobody_started_stops_when_the_check_fails() {
    let mut factory = Factory::new(&["poggle"]);
    let start = factory.run_until(|step| matches!(step, Step::Start(job) if is_review(job)));
    factory.carry_out(start);
    let review = factory.issue.runs.last().unwrap().id;
    let runs = &mut factory.issue.runs;
    let check = runs.iter_mut().find(|run| is_check(&run.job)).unwrap();
    check.status = Status::Ended(Outcome::Failed);
    factory.world.seen.clear();
    assert_eq!(factory.next(), Step::End(review, Outcome::Stopped));
}

#[test]
fn an_answer_counts_after_main_moved_again() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.carry_out(Step::Advance(IssueState::Ship));
    factory.move_main(repo("poggle"));
    factory.surprises.push((is_check, Outcome::Failed));
    let question = factory.run_until(is_who_was_wrong);
    factory.move_main(repo("poggle"));
    factory.carry_out(question);
    assert_eq!(
        factory.next(),
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Build
        }
    );
}

#[test]
fn a_third_failed_build_asks_a_person() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_check, Outcome::Failed); 3];
    let step = factory.run_until(is_help);
    assert_eq!(step, Step::Ask(Question::Help(Gap::TooManyAttempts)));
    assert_eq!(factory.issue.failures, 2);

    factory.issue.failures = 0;
    factory.issue.returns = 0;
    closed(&mut factory);
}

#[test]
fn a_conflict_builds_again_without_blame() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.move_main(repo("poggle"));
    factory
        .surprises
        .push((|job| matches!(job, Job::Combine { .. }), Outcome::Failed));
    assert_eq!(
        factory.run_until(is_back),
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Nobody
        }
    );
}

#[test]
fn a_build_goes_on_from_the_newest_that_asked() {
    let mut factory = Factory::new(&["poggle"]);
    let before = factory.world.main.commits.clone();
    let left = |number| Commits::from([(repo("poggle"), commit(number))]);
    let mut build = |start, outcome, asks| {
        let started = factory.run_until(is_start_of_build);
        let base = before.clone();
        assert_eq!(started, Step::Start(Job::Build { base, start }));
        factory.carry_out(started);
        factory.run_until(|step| *step == Step::Wait);
        let id = factory.issue.runs.last().unwrap().id;
        if asks {
            factory.save_question(id);
        }
        factory.surprises = vec![(is_build, outcome)];
        factory.run_until(|step| matches!(step, Step::Remove(_)));
        factory.move_main(repo("poggle"));
        if asks {
            let claimed = claim(&factory.issue, &factory.world.main);
            assert_eq!(claimed, Err(NotClaimed::OnHold));
            factory.answer();
        }
    };
    let passed =
        |number| Outcome::Passed(Output::Built(vec![part(repo("poggle"), commit(number))]));
    build(before.clone(), passed(50), true);
    build(left(50), Outcome::Broken(Cause::Refused), false);
    build(left(50), Outcome::Failed, true);
    build(left(50), passed(51), true);
    build(left(51), passed(52), false);
    closed(&mut factory);
    assert_eq!((factory.issue.failures, factory.issue.returns), (0, 0));
}

#[test]
fn an_answer_does_not_disturb_the_run_that_asked() {
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| *step == Step::Wait);
    let run = factory.issue.runs[0].id;
    factory.save_question(run);
    factory.answer();
    assert_eq!(factory.next(), Step::Wait, "it is still at work");
    let next = factory.run_until(|step| matches!(step, Step::Start(_)));
    assert_eq!(next, Step::Start(Job::Plan));
}

#[test]
fn a_no_sends_the_change_back_and_is_not_asked_again() {
    let mut factory = Factory::new(&["poggle"]);
    let question = factory.run_until(|step| matches!(step, Step::Ask(_)));
    factory.carry_out(question);
    factory
        .issue
        .merge_answers
        .iter_mut()
        .for_each(|answered| answered.answer = Answer::No);
    assert_eq!(
        factory.run_until(|step| !matches!(step, Step::Remove(_))),
        Step::Back {
            to: IssueState::Build,
            blame: Blame::Nobody
        }
    );
}

#[test]
fn a_run_with_nothing_to_combine_counts_as_broken() {
    let mut factory = Factory::new(&["poggle"]);
    factory.save(Job::Combine {
        intent: Intent::Change,
        base: factory.world.main.commits.clone(),
    });
    assert_eq!(
        factory.next(),
        Step::End(RunId::new(1), Outcome::Broken(Cause::Unusable))
    );
}

#[test]
fn on_hold_only_live_checks_and_reverts_start() {
    let landing = |purpose| {
        Job::Land(Landing {
            purpose,
            repo: repo("poggle"),
            base: commit(1),
            head: commit(2),
            proof: RunId::new(1),
            checked_repos: BTreeSet::new(),
        })
    };
    let combine = |intent| Job::Combine {
        intent,
        base: [(repo("poggle"), commit(1))].into(),
    };
    let because = RunId::new(9);
    let start = |job: Job| {
        let mut factory = Factory::new(&["poggle"]);
        factory.save(job);
        factory.issue.paused = true;
        factory.next()
    };
    assert!(matches!(start(Job::LiveCheck), Step::Launch(_)));
    for job in [
        combine(Intent::Revert { because }),
        landing(Purpose::Revert),
    ] {
        assert!(job.runs_while_held());
    }
    let change = Change {
        base: [(repo("poggle"), commit(1))].into(),
        parts: vec![part(repo("poggle"), commit(2))],
    };
    for job in [
        Job::Plan,
        Job::WriteChecks {
            interface: None,
            covers: BTreeSet::from([criterion("sums", 1)]),
        },
        Job::TryChecks { checks: commit(3) },
        Job::Build {
            base: change.base.clone(),
            start: change.base.clone(),
        },
        Job::Check {
            change: change.clone(),
            checks: commit(3),
        },
        Job::Review { change },
        combine(Intent::Change),
        landing(Purpose::Change),
    ] {
        assert_eq!(start(job), Step::Wait);
    }
    let mut paused = Factory::new(&["poggle"]);
    paused.issue.paused = true;
    assert_eq!(paused.next(), Step::Wait);
}

#[test]
fn a_run_ends_when_its_pod_is_gone_late_or_makes_no_sense() {
    let end_after = |change: fn(&mut Factory)| {
        let mut factory = Factory::new(&["poggle"]);
        factory.run_until(|step| *step == Step::Wait);
        change(&mut factory);
        factory.next()
    };
    let id = RunId::new(1);
    assert_eq!(
        end_after(|factory| factory.world.seen.clear()),
        Step::End(id, Outcome::Broken(Cause::Lost))
    );
    assert_eq!(
        end_after(|factory| factory.world.now = Moment(1000)),
        Step::End(id, Outcome::Broken(Cause::TimedOut))
    );
    assert_eq!(
        end_after(|factory| {
            let nonsense = Outcome::Passed(Output::Checks(commit(3)));
            factory
                .world
                .seen
                .insert(RunId::new(1), Seen::Finished(nonsense));
        }),
        Step::End(id, Outcome::Broken(Cause::Unusable))
    );
}

#[test]
fn a_new_meaning_stops_the_build_before_it_plans_again() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Plan);
    factory.issue.state = IssueState::Build;
    factory.run_until(|step| *step == Step::Wait);
    factory.issue.covers = BTreeSet::from([criterion("sums", 2)]);
    let end = factory.next();
    assert!(matches!(end, Step::End(_, Outcome::Stopped)), "{end:?}");
    factory.carry_out(end);
    assert_eq!(
        factory.run_until(is_back),
        Step::Back {
            to: IssueState::Plan,
            blame: Blame::Nobody
        }
    );
    closed(&mut factory);
}

#[test]
fn one_person_claims_a_build_and_loses_it_when_they_go_silent() {
    let mut factory = Factory::new(&["poggle"]);
    factory.issue.builder = Builder::Claim;
    assert_eq!(
        claim(&factory.issue, &factory.world.main),
        Err(NotClaimed::NotReady)
    );
    let mut factory = factory.at_open_gate(IssueState::Plan);
    factory.issue.state = IssueState::Build;
    assert_eq!(
        factory.run_until(|step| !matches!(step, Step::Remove(_))),
        Step::Wait
    );

    let job = claim(&factory.issue, &factory.world.main).unwrap();
    factory.save(job);
    let run = factory.issue.runs.last_mut().unwrap();
    run.place = Place::Local(ADA);
    run.status = Status::Started;
    let run = run.clone();
    assert_eq!(
        claim(&factory.issue, &factory.world.main),
        Err(NotClaimed::Taken)
    );
    assert_eq!(factory.next(), Step::Wait);

    factory.world.now = run.expires_at;
    assert_eq!(
        factory.next(),
        Step::End(run.id, Outcome::Broken(Cause::TimedOut))
    );
    let step = factory.next();
    factory.carry_out(step);
    claim(&factory.issue, &factory.world.main).unwrap();

    factory.issue.paused = true;
    assert_eq!(
        claim(&factory.issue, &factory.world.main),
        Err(NotClaimed::OnHold)
    );
}

#[test]
fn a_dropped_issue_stops_its_runs() {
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| *step == Step::Wait);
    assert!(can_be_dropped(&factory.issue));
    factory.issue.state = IssueState::Closed;
    let id = RunId::new(1);
    assert_eq!(factory.next(), Step::End(id, Outcome::Stopped));
    let step = factory.next();
    factory.carry_out(step);
    assert_eq!(factory.next(), Step::Remove(id));
}

#[test]
fn a_closed_issue_waits_for_the_answer_about_a_landing_that_was_sent() {
    let mut factory = with_sent_landing();
    factory.issue.state = IssueState::Closed;
    let wait = factory.run_until(|step| !matches!(step, Step::Remove(_)));
    assert_eq!(wait, Step::Wait);
    factory.carry_out(wait);

    let landed = Outcome::Passed(Output::Landed(factory.landings().remove(0).head));
    let id = factory.issue.runs.last().unwrap().id;
    assert_eq!(factory.next(), Step::End(id, landed));
}

#[test]
fn a_closed_issue_drops_the_result_of_a_run_that_can_be_stopped() {
    let mut factory = Factory::new(&["poggle"]);
    let wait = factory.run_until(|step| *step == Step::Wait);
    factory.carry_out(wait);
    factory.issue.state = IssueState::Closed;
    let stopped = Step::End(RunId::new(1), Outcome::Stopped);
    assert_eq!(factory.next(), stopped);
}

#[test]
fn nothing_lands_for_a_goal_that_its_owner_refused() {
    for state in [IssueState::Plan, IssueState::Build, IssueState::Prove] {
        let mut factory = Factory::new(&["poggle"]).at_open_gate(state);
        let goal = factory.issue.goal.as_mut().unwrap();
        goal.answers.push(Answered {
            answer: Answer::No,
            ..yes(ADA, version("goal"))
        });
        factory.run_until(|step| *step == Step::Wait);
        assert_eq!(factory.issue.state, state);
    }
}

#[test]
fn a_new_goal_needs_a_new_yes_and_a_new_interface_needs_new_checks() {
    let wrote = |factory: &Factory| {
        let is_writing = |job: &&Job| matches!(job, Job::WriteChecks { .. });
        factory.launched.iter().filter(is_writing).count()
    };
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.issue.goal.as_mut().unwrap().version = version("one more criterion");
    closed(&mut factory);
    assert_eq!(wrote(&factory), 1);
    assert!(factory.asked.iter().any(|question| matches!(
        question,
        Question::Approve(Unapproved {
            approval: Approval::Goal,
            ..
        })
    )));

    let mut changed = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    changed.issue.goal.as_mut().unwrap().interface = version("another interface");
    closed(&mut changed);
    assert_eq!(wrote(&changed), 2);
}

#[test]
fn checks_that_were_never_tried_let_nothing_land() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Build);
    let more = BTreeSet::from([criterion("sums", 1), criterion("folds", 1)]);
    factory.issue.covers = more.clone();
    factory.save(Job::WriteChecks {
        covers: more,
        interface: Some(version("interface")),
    });
    let late = factory.issue.runs.last_mut().unwrap();
    late.status = Status::Ended(Outcome::Passed(Output::Checks(commit(77))));
    assert_eq!(
        factory.next(),
        Step::Back {
            to: IssueState::Plan,
            blame: Blame::Nobody
        }
    );
}

#[test]
fn a_revert_that_cannot_go_on_asks_a_person_even_when_paused() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.surprises.push((
        |job| {
            matches!(
                job,
                Job::Combine {
                    intent: Intent::Revert { .. },
                    ..
                }
            )
        },
        Outcome::Failed,
    ));
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    factory.issue.paused = true;
    let step = factory.run_until(|step| matches!(step, Step::Ask(_)));
    assert!(matches!(step, Step::Ask(Question::Help(Gap::Failed(_)))));
    factory.issue.undecided = true;
    assert_eq!(factory.next(), Step::Wait);
}

#[test]
fn nobody_approves_a_change_that_came_out_again() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    let asked = factory.asked.len();
    factory.issue.owner = PersonId::new(3);
    factory.run_until(is_back);
    assert_eq!(factory.asked.len(), asked);
}

#[test]
fn an_owner_without_access_loses_the_issue_and_only_their_own_runs() {
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| matches!(step, Step::MarkStarted(_)));
    factory.issue.owner_access = lost(Some(BOB));
    factory.issue.undecided = true;
    let run = factory.issue.runs[0].id;
    let stop = Step::End(run, Outcome::Stopped);
    for (place, next) in [
        (Place::Pod, stop.clone()),
        (Place::Local(ADA), stop),
        (Place::Local(BOB), Step::GiveTo(BOB)),
    ] {
        factory.issue.runs[0].place = place;
        assert_eq!(factory.next(), next);
    }
    factory.issue.state = IssueState::Closed;
    assert_ne!(factory.next(), Step::GiveTo(BOB));
}

#[test]
fn a_landing_on_its_way_goes_on_for_the_next_owner() {
    let mut factory = with_saved_landing();
    factory.issue.owner_access = lost(Some(BOB));
    assert_eq!(factory.next(), Step::GiveTo(BOB));
}

#[test]
fn nobody_claims_an_issue_that_waits_for_its_next_owner() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Plan);
    factory.issue.state = IssueState::Build;
    claim(&factory.issue, &factory.world.main).unwrap();
    factory.issue.owner_access = lost(Some(BOB));
    let claimed = claim(&factory.issue, &factory.world.main);
    assert_eq!(claimed, Err(NotClaimed::OnHold));
}

#[test]
fn without_an_owner_only_core_goes_on_with_a_revert() {
    let mut factory = Factory::new(&["poggle"]);
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    factory.issue.owner_access = lost(None);
    assert_eq!(factory.next(), Step::Wait);

    factory.issue.owner_access = OwnerAccess::Kept;
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(|step| matches!(step, Step::Start(Job::Combine { .. })));
    factory.issue.owner_access = lost(None);
    factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
}

#[test]
fn what_is_left_shrinks_with_each_landing_and_comes_out_backwards() {
    let mut factory = Factory::new(&["api", "web", "api"]);
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    let revert = Intent::Revert {
        because: RunId::new(1),
    };
    assert_eq!(factory.issue.edits(Intent::Change), []);
    factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
    let parts = factory.issue.built().unwrap().differences();
    let apply = |left: &[Difference]| -> Vec<_> { left.iter().cloned().map(Edit::Apply).collect() };
    let take_out = |landed: &[Difference]| -> Vec<_> {
        landed.iter().rev().cloned().map(Edit::Revert).collect()
    };
    assert_eq!(factory.issue.edits(Intent::Change), apply(&parts));
    assert_eq!(factory.issue.edits(revert), []);

    land_first(&mut factory);
    assert_eq!(factory.issue.edits(Intent::Change), apply(&parts[1..]));
    assert_eq!(factory.issue.edits(revert), take_out(&parts[..1]));

    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    assert_eq!(factory.issue.edits(Intent::Change), []);
    assert_eq!(factory.issue.edits(revert), take_out(&parts));

    factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
    land_first(&mut factory);
    assert!(factory.issue.has_landed());
    assert_eq!(factory.issue.edits(revert), take_out(&parts[..2]));
    factory.run_until(is_back);
    assert_eq!(factory.issue.edits(revert), []);
}

#[test]
fn a_part_comes_out_alone_when_another_issue_landed_after_it() {
    let mut factory = Factory::new(&["poggle", "poggle"]);
    land_first(&mut factory);
    factory.move_main(repo("poggle"));
    factory
        .surprises
        .push((|job| *job == Job::LiveCheck, Outcome::Failed));
    factory.run_until(|step| *step == Step::Start(Job::LiveCheck));
    let landed = factory.landings().into_iter().rev();
    let landed = landed.map(|landing| (landing.base, landing.head));
    let revert = Intent::Revert {
        because: RunId::new(1),
    };
    let edits = factory.issue.edits(revert).into_iter();
    let edits: Vec<_> = edits
        .map(|edit| edit.difference().clone())
        .map(|part| (part.base, part.head))
        .collect();
    assert_eq!(edits, landed.collect::<Vec<_>>());
    assert_ne!(edits[0].0, edits[1].1, "what the other issue changed stays");
}

/// Goes on until the attempt is over, and says what sends it back.
fn goes_back(factory: &mut Factory) -> Vec<Setback> {
    let back = factory.run_until(is_back);
    let setbacks = factory.issue.setbacks();
    factory.carry_out(back);
    setbacks
}

fn setbacks_after(surprises: Vec<Surprise>) -> Vec<Setback> {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = surprises;
    goes_back(&mut factory)
}

#[expect(clippy::unwrap_used, reason = "a job that never ran fails the test")]
fn last(factory: &Factory, is_meant: fn(&Job) -> bool) -> RunId {
    let mut runs = factory.issue.runs.iter().rev();
    runs.find(|run| is_meant(&run.job)).unwrap().id
}

const fn is_review(job: &Job) -> bool {
    matches!(job, Job::Review { .. })
}

fn refuse_merge(factory: &mut Factory) {
    let answers = factory.issue.merge_answers.iter_mut();
    answers.for_each(|answered| answered.answer = Answer::No);
}

#[test]
fn an_attempt_that_goes_well_has_no_setback() {
    let factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Ship);
    assert_eq!(factory.issue.setbacks(), []);
}

#[test]
fn a_setback_names_the_run_that_says_why() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_build, Outcome::Failed), (is_review, Outcome::Failed)];
    let first = goes_back(&mut factory);
    assert_eq!(first, [Setback::Build(last(&factory, is_build))]);
    let second = goes_back(&mut factory);
    assert_eq!(second, [Setback::Review(last(&factory, is_review))]);
    for run in &factory.issue.runs {
        // The next build reads what these said.
        let is_read = is_build(&run.job) || is_review(&run.job);
        assert!(!is_read || !run.job.facts().is_secret);
    }
}

#[test]
fn a_setback_names_no_run_of_the_hidden_checks() {
    assert_eq!(
        setbacks_after(vec![(is_check, Outcome::Failed)]),
        [Setback::HiddenChecks]
    );
    assert_eq!(
        setbacks_after(vec![(|job| *job == Job::LiveCheck, Outcome::Failed)]),
        [Setback::LiveCheck]
    );
}

#[test]
fn a_build_without_the_planned_map_change_is_told_so() {
    assert_eq!(
        setbacks_after(vec![(is_check, Outcome::Passed(Output::Map(None)))]),
        [Setback::SameMap]
    );
}

#[test]
fn a_wrong_check_is_no_setback_for_the_builder() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises.push((is_check, Outcome::Failed));
    factory.fault = Fault::Checks;
    assert_eq!(goes_back(&mut factory), []);
}

#[test]
fn a_conflict_is_a_setback() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.move_main(repo("poggle"));
    factory
        .surprises
        .push((|job| matches!(job, Job::Combine { .. }), Outcome::Failed));
    assert_eq!(goes_back(&mut factory), [Setback::Conflict]);
}

#[test]
fn a_no_is_a_setback_only_for_the_change_that_it_refused() {
    let mut factory = Factory::new(&["poggle"]);
    let question = factory.run_until(|step| matches!(step, Step::Ask(_)));
    factory.carry_out(question);
    refuse_merge(&mut factory);
    let version = factory.issue.built().unwrap().version();
    assert_eq!(goes_back(&mut factory), [Setback::Refused(version)]);

    factory.surprises.push((is_check, Outcome::WrongCheck));
    assert_eq!(goes_back(&mut factory), []);
}

#[test]
fn the_next_owner_can_refuse_what_was_combined_with_a_newer_main() {
    let mut factory = Factory::new(&["poggle"]).at_open_gate(IssueState::Prove);
    factory.move_main(repo("poggle"));
    factory.run_until(|step| matches!(step, Step::Start(Job::Land(_))));
    let next_owner = PersonId::new(3);
    factory.issue.owner_access = lost(Some(next_owner));
    let question = factory.run_until(|step| matches!(step, Step::Ask(_)));
    factory.carry_out(question);
    refuse_merge(&mut factory);
    let version = factory.issue.built().unwrap().version();
    assert_eq!(goes_back(&mut factory), [Setback::Refused(version)]);
}

#[test]
fn a_run_that_a_person_let_try_again_is_no_setback() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_review, Outcome::Failed), (is_check, Outcome::Failed)];
    factory.run_until(is_back);
    let review = last(&factory, is_review);
    factory.issue.retried.insert(review);
    assert_eq!(goes_back(&mut factory), [Setback::HiddenChecks]);
}

#[test]
fn every_reason_is_named_from_old_to_new() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_check, Outcome::Failed), (is_review, Outcome::Failed)];
    let setbacks = goes_back(&mut factory);
    let review = Setback::Review(last(&factory, is_review));
    assert_eq!(setbacks, [Setback::HiddenChecks, review]);
}

#[test]
fn failed_required_checks_go_back_to_the_builder_and_count() {
    let is_change = |job: &Job| is_landing(job, Purpose::Change);
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![(is_change, Outcome::Failed); 3];
    let main = factory.world.main.clone();
    for failures in 1..3 {
        let setbacks = goes_back(&mut factory);
        let landing = last(&factory, is_change);
        assert_eq!(setbacks, [Setback::RequiredChecks(landing)]);
        assert_eq!(factory.issue.state, IssueState::Build);
        assert_eq!(factory.issue.failures, failures);
        assert_eq!(factory.world.main, main);
    }
    let question = factory.run_until(|step| matches!(step, Step::Ask(Question::Help(_))));
    assert_eq!(question, Step::Ask(Question::Help(Gap::TooManyAttempts)));
}

#[test]
fn a_part_that_landed_comes_out_when_required_checks_fail_in_the_next_repo() {
    let mut factory = Factory::new(&["api", "web"]);
    factory.surprises.push((
        |job| matches!(job, Job::Land(landing) if landing.repo == repo("web")),
        Outcome::Failed,
    ));
    let setbacks = goes_back(&mut factory);
    let failed = last(&factory, |job| is_landing(job, Purpose::Change));
    assert_eq!(setbacks, [Setback::RequiredChecks(failed)]);
    let last = factory.landings().pop().unwrap();
    assert_eq!((last.purpose, last.repo), (Purpose::Revert, repo("api")));
}

#[test]
fn a_person_helps_when_required_checks_stop_a_revert() {
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![
        (|job| *job == Job::LiveCheck, Outcome::Failed),
        (|job| is_landing(job, Purpose::Revert), Outcome::Failed),
    ];
    factory.run_until(is_help);
    let landing = last(&factory, |job| is_landing(job, Purpose::Revert));
    assert_eq!(
        factory.next(),
        Step::Ask(Question::Help(Gap::Failed(landing)))
    );
}

#[test]
fn a_person_helps_after_a_failed_revert_wherever_main_is_then() {
    let is_revert = |job: &Job| is_landing(job, Purpose::Revert);
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises = vec![
        (|job| *job == Job::LiveCheck, Outcome::Failed),
        (is_revert, Outcome::Failed),
    ];
    factory.run_until(is_help);
    let help = Step::Ask(Question::Help(Gap::Failed(last(&factory, is_revert))));
    factory.world.main.busy.insert(repo("poggle"));
    assert_eq!(factory.next(), help);
    factory.world.main.busy.clear();
    factory.move_main(repo("poggle"));
    assert_eq!(factory.next(), help);
    factory.issue.retried.insert(last(&factory, is_revert));
    goes_back(&mut factory);
}

#[test]
fn a_new_owner_is_not_asked_about_a_change_that_failed_to_land() {
    let mut factory = Factory::new(&["poggle"]);
    factory
        .surprises
        .push((|job| is_landing(job, Purpose::Change), Outcome::Failed));
    let end = factory.run_until(|step| matches!(step, Step::End(_, Outcome::Failed)));
    factory.carry_out(end);
    factory.issue.owner = PersonId::new(3);
    assert!(is_back(&factory.next()));
}

#[test]
fn failed_required_checks_count_also_when_another_issue_lands_right_after() {
    let is_change = |job: &Job| is_landing(job, Purpose::Change);
    let mut factory = Factory::new(&["poggle"]);
    factory.surprises.push((is_change, Outcome::Failed));
    let end = factory.run_until(|step| matches!(step, Step::End(_, Outcome::Failed)));
    factory.carry_out(end);
    factory.world.main.busy.insert(repo("poggle"));
    assert!(is_back(&factory.next()));
    factory.world.main.busy.clear();
    factory.move_main(repo("poggle"));
    let landing = last(&factory, is_change);
    assert_eq!(goes_back(&mut factory), [Setback::RequiredChecks(landing)]);
}

#[test]
fn a_part_comes_out_also_when_main_of_the_failed_repo_moves() {
    let mut factory = Factory::new(&["api", "web"]);
    factory.surprises.push((
        |job| matches!(job, Job::Land(landing) if landing.repo == repo("web")),
        Outcome::Failed,
    ));
    let end = factory.run_until(|step| matches!(step, Step::End(_, Outcome::Failed)));
    factory.carry_out(end);
    factory.move_main(repo("web"));
    goes_back(&mut factory);
    let last = factory.landings().pop().unwrap();
    assert_eq!((last.purpose, last.repo), (Purpose::Revert, repo("api")));
}
