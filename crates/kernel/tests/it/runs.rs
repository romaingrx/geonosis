use kernel::{
    actors::Caller,
    ids::RunId,
    issues::IssueState,
    repos::{Change, Commits},
    runs::{
        Cause, Intent, Job, Landing, Moment, NotAccepted, Outcome, Output, Place, Pod, Purpose,
        Role, Run, Status,
    },
};

use crate::factory::{ADA, BOB, commit, repo};

fn build(status: Status) -> Run {
    Run {
        id: RunId::new(1),
        attempt: Some(1),
        job: Job::Build {
            base: Commits::from([(repo("poggle"), commit(1))]),
            start: Commits::from([(repo("poggle"), commit(1))]),
        },
        place: Place::Local(ADA),
        status,
        expires_at: Moment(10),
    }
}

fn built(name: &str) -> Outcome {
    Outcome::Passed(Output::Built(Commits::from([(repo(name), commit(2))])))
}

#[test]
fn a_worker_that_lost_its_claim_can_hand_in_nothing() {
    assert_eq!(build(Status::Started).accept(&built("poggle")), Ok(()));
    let lost = build(Status::Ended(Outcome::Broken(Cause::TimedOut)));
    assert_eq!(lost.accept(&built("poggle")), Err(NotAccepted::Ended));
}

#[test]
fn only_the_worker_of_a_run_can_hand_in_and_only_in_time() {
    let in_pod = Run {
        place: Place::Pod,
        ..build(Status::Started)
    };
    let local = build(Status::Started);
    let in_core = Run {
        place: Place::Core,
        ..build(Status::Started)
    };
    let callers = [
        Caller::Run(in_pod.id),
        Caller::Run(RunId::new(2)),
        Caller::Geo(ADA),
        Caller::Geo(BOB),
        Caller::Web(ADA),
    ];
    for (run, theirs) in [
        (in_pod, Some(callers[0])),
        (local, Some(callers[2])),
        (in_core, None),
    ] {
        for caller in callers {
            let expected = if Some(caller) == theirs {
                (Ok(()), Err(NotAccepted::Ended))
            } else {
                (Err(NotAccepted::NotYours), Err(NotAccepted::NotYours))
            };
            let hand_in = |now| run.hand_in(caller, Moment(now), &built("poggle"));
            assert_eq!((hand_in(9), hand_in(10)), expected);
        }
    }
}

#[test]
fn a_builder_can_hand_in_only_a_build_of_its_repos() {
    let run = build(Status::Started);
    for outcome in [
        Outcome::Passed(Output::Nothing),
        Outcome::Passed(Output::Checks(commit(2))),
        Outcome::Passed(Output::Map(None)),
        Outcome::Passed(Output::Landed(commit(2))),
        Outcome::WrongCheck,
        built("another"),
    ] {
        assert_eq!(run.accept(&outcome), Err(NotAccepted::WrongResult));
    }
}

#[test]
fn the_hidden_checks_never_share_a_pod_with_the_product() {
    let trial = Job::TryChecks { checks: commit(1) };
    assert_eq!(trial.facts().pods, [Pod::Product, Pod::Checks]);
    let writing = Job::WriteChecks {
        covers: [].into(),
        interface: None,
    };
    assert_eq!(writing.facts().role, Some(Role::Checker));
    assert!(writing.facts().is_secret);
    assert!(Job::LiveCheck.facts().is_secret);
    assert!(!build(Status::Asked).job.facts().is_secret);
    assert_eq!(build(Status::Asked).job.facts().pods, [Pod::Work]);
}

#[test]
fn words_about_the_hidden_checks_wait_until_the_issue_is_closed() {
    assert!(!IssueState::Ship.shows_words_of(&Job::LiveCheck));
    assert!(IssueState::Closed.shows_words_of(&Job::LiveCheck));
    assert!(IssueState::Build.shows_words_of(&build(Status::Asked).job));
}

#[test]
fn only_core_can_stop_a_run() {
    let run = build(Status::Started);
    let stopped = run.hand_in(Caller::Geo(ADA), Moment(0), &Outcome::Stopped);
    assert_eq!(stopped, Err(NotAccepted::WrongResult));
}

#[test]
fn only_a_build_is_handed_in_from_a_local_machine() {
    let run = Run {
        job: Job::LiveCheck,
        ..build(Status::Started)
    };
    let passed = Outcome::Passed(Output::Nothing);
    let handed_in = run.hand_in(Caller::Geo(ADA), Moment(0), &passed);
    assert_eq!(handed_in, Err(NotAccepted::NotYours));
}

#[test]
fn only_a_plan_and_a_build_can_end_with_a_question() {
    let poggle = |number| Commits::from([(repo("poggle"), commit(number))]);
    let change = Change {
        base: poggle(1),
        head: poggle(2),
    };
    let another = Commits::from([(repo("another"), commit(2))]);
    for (job, allowed) in [
        (Job::Plan, Some(Commits::new())),
        (build(Status::Started).job, Some(poggle(2))),
        (
            Job::WriteChecks {
                covers: [].into(),
                interface: None,
            },
            None,
        ),
        (Job::TryChecks { checks: commit(1) }, None),
        (Job::TryAccess, None),
        (
            Job::Check {
                change: change.clone(),
                checks: commit(1),
            },
            None,
        ),
        (
            Job::Judge {
                check: RunId::new(2),
            },
            None,
        ),
        (Job::Review { change }, None),
        (
            Job::Combine {
                intent: Intent::Change,
                base: poggle(1),
            },
            None,
        ),
        (
            Job::Land(Landing {
                purpose: Purpose::Change,
                repo: repo("poggle"),
                base: commit(1),
                head: commit(2),
                proof: RunId::new(2),
            }),
            None,
        ),
        (Job::LiveCheck, None),
    ] {
        let run = Run {
            job,
            ..build(Status::Started)
        };
        for commits in [Commits::new(), poggle(2), another.clone()] {
            let expected = if allowed.as_ref() == Some(&commits) {
                Ok(())
            } else {
                Err(NotAccepted::WrongResult)
            };
            let asked = run.accept(&Outcome::NeedsAnswer(commits.clone()));
            assert_eq!(asked, expected, "{:?} with {commits:?}", run.job);
        }
    }
}
