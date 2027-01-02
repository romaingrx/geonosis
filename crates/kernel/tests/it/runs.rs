use std::collections::BTreeSet;

use kernel::{
    actors::Caller,
    ids::RunId,
    issues::IssueState,
    repos::{Change, Commits, Difference},
    runs::{
        Built, Cause, Intent, Job, Landed, Landing, Moment, NotAccepted, NotSteered, Outcome,
        Output, Place, Pod, Purpose, Role, Run, Status, as_landed, build_of, landed_as,
    },
};

use crate::factory::{ADA, BOB, commit, part, repo};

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
        main: Commits::new(),
    }
}

/// Ends with those that know something about the hidden checks.
fn every_job() -> [Job; 9] {
    let checks = commit(1);
    let change = Change {
        base: [(repo("poggle"), commit(1))].into(),
        parts: vec![part(repo("poggle"), commit(2))],
    };
    [
        Job::Plan,
        build(Status::Asked).job,
        Job::Review {
            change: change.clone(),
        },
        Job::Combine {
            intent: Intent::Change,
            base: change.base.clone(),
        },
        Job::Land(Landing {
            purpose: Purpose::Change,
            repo: repo("poggle"),
            base: commit(1),
            head: commit(2),
            proof: RunId::new(1),
            checked_repos: BTreeSet::new(),
        }),
        Job::WriteChecks {
            covers: [].into(),
            interface: None,
        },
        Job::TryChecks {
            checks: checks.clone(),
        },
        Job::Check { change, checks },
        Job::LiveCheck,
    ]
}

fn built(name: &str) -> Outcome {
    Outcome::Passed(Output::Built(vec![part(repo(name), commit(2))]))
}

/// The first part has landed, so main is the only difference.
#[test]
fn a_merge_names_its_build_and_not_a_combination_of_the_same_commits() {
    let change = Change {
        base: [(repo("api"), commit(1)), (repo("web"), commit(2))].into(),
        parts: vec![part(repo("api"), commit(3)), part(repo("web"), commit(4))],
    };
    let run = |id, job| Run {
        id: RunId::new(id),
        job,
        ..build(Status::Ended(Outcome::Passed(Output::Built(
            change.parts.clone(),
        ))))
    };
    let runs = [
        run(
            1,
            Job::Build {
                base: change.base.clone(),
                start: change.base.clone(),
            },
        ),
        run(
            2,
            Job::Combine {
                intent: Intent::Change,
                base: change.after(1),
            },
        ),
    ];
    let version = change.version();
    let expected = Built {
        run: &runs[0],
        change,
        number: 1,
    };
    assert_eq!(build_of(&runs, &version), Some(expected));
}

/// The second attempt built twice, and the third one after the change came out again.
#[test]
fn a_commit_on_main_leads_to_the_last_build_before_it() {
    let passed = |output| Status::Ended(Outcome::Passed(output));
    let run = |id, attempt, status| Run {
        id: RunId::new(id),
        attempt: Some(attempt),
        ..build(status)
    };
    let built = |id, attempt| {
        run(
            id,
            attempt,
            passed(Output::Built(vec![part(repo("poggle"), commit(3))])),
        )
    };
    let landed = |id, purpose, on_main| Run {
        job: Job::Land(Landing {
            purpose,
            repo: repo("poggle"),
            base: commit(1),
            head: commit(3),
            proof: RunId::new(1),
            checked_repos: BTreeSet::new(),
        }),
        ..run(id, 2, passed(Output::Landed(commit(on_main))))
    };
    let runs = [
        built(1, 1),
        built(2, 2),
        run(3, 2, Status::Ended(Outcome::Failed)),
        built(4, 2),
        run(5, 2, Status::Ended(Outcome::Failed)),
        landed(6, Purpose::Change, 7),
        landed(7, Purpose::Revert, 8),
        built(8, 3),
    ];
    let change = Change {
        base: [(repo("poggle"), commit(1))].into(),
        parts: vec![part(repo("poggle"), commit(3))],
    };
    let expected = Landed::Change(Built {
        run: &runs[3],
        change,
        number: 3,
    });
    let of = |name, on_main| landed_as(&runs, &repo(name), &commit(on_main));
    assert_eq!(of("poggle", 7), Some(expected));
    assert_eq!(of("poggle", 8), Some(Landed::Revert));
    assert_eq!(of("poggle", 9), None);
    assert_eq!(of("other", 7), None);
}

#[test]
fn a_part_on_main_counts_as_it_landed_and_the_others_as_they_were_built() {
    let change = Change {
        base: [(repo("api"), commit(1)), (repo("web"), commit(2))].into(),
        parts: vec![part(repo("api"), commit(3)), part(repo("web"), commit(4))],
    };
    let landing = |purpose, base, head| {
        Job::Land(Landing {
            purpose,
            repo: repo("api"),
            base: commit(base),
            head: commit(head),
            proof: RunId::new(1),
            checked_repos: BTreeSet::new(),
        })
    };
    let run = |id, attempt, job| Run {
        id: RunId::new(id),
        attempt: Some(attempt),
        job,
        ..build(Status::Ended(Outcome::Passed(Output::Landed(commit(9)))))
    };
    let runs = [
        run(1, 1, landing(Purpose::Change, 7, 8)),
        Run {
            attempt: Some(2),
            id: RunId::new(2),
            ..build(Status::Ended(built("api")))
        },
        run(3, 2, landing(Purpose::Revert, 10, 11)),
        Run {
            status: Status::Started,
            ..run(4, 2, landing(Purpose::Change, 12, 13))
        },
        run(5, 2, landing(Purpose::Change, 5, 6)),
    ];
    let difference = |name, base, head| Difference {
        repo: repo(name),
        base: commit(base),
        head: commit(head),
    };
    let built = Built {
        run: &runs[1],
        change,
        number: 1,
    };
    assert_eq!(
        as_landed(&runs, &built),
        [difference("api", 5, 6), difference("web", 2, 4)]
    );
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
fn each_part_of_a_build_brings_something_new() {
    let run = build(Status::Started);
    let of = |commits: &[u8]| {
        let parts = commits.iter().map(|one| part(repo("poggle"), commit(*one)));
        run.accept(&Outcome::Passed(Output::Built(parts.collect())))
    };
    assert_eq!(of(&[2, 3, 4]), Ok(()));
    for wrong in [&[][..], &[1], &[2, 2], &[2, 3, 3]] {
        assert_eq!(of(wrong), Err(NotAccepted::NothingNew), "{wrong:?}");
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
fn nobody_quotes_a_run_that_can_tell_about_the_hidden_checks() {
    let can_be_quoted = every_job().map(|job| {
        let ended = Status::Ended(Outcome::Failed);
        Run {
            job,
            ..build(ended)
        }
        .can_be_quoted()
    });
    assert_eq!(
        can_be_quoted,
        [true, true, true, true, true, false, false, false, false]
    );
    assert!(!build(Status::Started).can_be_quoted());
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
fn only_a_plan_and_a_build_can_ask() {
    let asked = every_job().map(|job| {
        let run = Run {
            job,
            place: Place::Pod,
            ..build(Status::Started)
        };
        run.ask(Caller::Run(run.id), Moment(0))
    });
    let (first, others) = asked.split_at(2);
    assert_eq!(first, [Ok(()), Ok(())]);
    assert_eq!(others, [Err(NotAccepted::MayNotAsk); 7]);
}

/// The others have to stay independent.
#[test]
fn a_person_steers_only_a_plan_and_a_build_that_work_in_a_pod() {
    let run = |job| Run {
        job,
        place: Place::Pod,
        ..build(Status::Started)
    };
    let steered = every_job().map(|job| run(job).check_steered(Moment(0)));
    let (first, others) = steered.split_at(2);
    assert_eq!(first, [Ok(()), Ok(())]);
    assert_eq!(others, [Err(NotSteered::Independent); 7]);

    let local = build(Status::Started).check_steered(Moment(0));
    assert_eq!(local, Err(NotSteered::Independent));
    assert_eq!(
        run(Job::Plan).check_steered(Moment(10)),
        Err(NotSteered::Ended)
    );
    let ended = Run {
        status: Status::Ended(Outcome::Stopped),
        ..run(Job::Plan)
    };
    assert_eq!(ended.check_steered(Moment(0)), Err(NotSteered::Ended));
}
