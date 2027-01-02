//! A core and an outside world in memory, which do what the kernel says.

#![expect(
    clippy::expect_used,
    clippy::panic,
    reason = "a fake that cannot go on fails the test"
)]

use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    approvals::{Answer, Answered, Owners, Version},
    commits::CommitHash,
    criteria::Covered,
    gates::{Approval, Main, Unapproved},
    ids::{PersonId, RunId},
    issues::{Builder, Fault, Goal, Issue, IssueState, MapApproval, OwnerAccess, Proving},
    repos::{Commits, Part, Repo},
    runs::{Cause, Job, Landing, Moment, Outcome, Output, Run, Status},
    steps::{Blame, Question, Seen, Step, World, next_step},
};

pub(crate) const ADA: PersonId = PersonId::new(1);
pub(crate) const BOB: PersonId = PersonId::new(2);

/// A result for the next job of this kind, instead of the usual one.
pub(crate) type Surprise = (fn(&Job) -> bool, Outcome);

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(crate) struct Factory {
    pub(crate) issue: Issue,
    /// The repo of each part that a build makes.
    pub(crate) parts: Vec<Repo>,
    pub(crate) world: World,
    /// Each is used once.
    pub(crate) surprises: Vec<Surprise>,
    /// What the owner says when a hidden check fails.
    pub(crate) fault: Fault,
    /// Everything that was started outside.
    pub(crate) launched: Vec<Job>,
    pub(crate) asked: Vec<Question>,
    pub(crate) unanswered: BTreeSet<RunId>,
    pub(crate) next_commit: u8,
}

pub(crate) fn repo(name: &str) -> Repo {
    Repo::parse(&format!("ada/{name}")).expect("this is an owner and a name")
}

pub(crate) fn commit(number: u8) -> CommitHash {
    CommitHash::parse(&format!("{number:040x}")).expect("forty digits are a commit")
}

pub(crate) const fn part(repo: Repo, commit: CommitHash) -> Part {
    Part { repo, commit }
}

pub(crate) fn version(text: &str) -> Version {
    Version::new(text.to_owned())
}

pub(crate) fn criterion(id: &str, revision: u32) -> Covered {
    Covered::Criterion {
        id: id.to_owned(),
        revision,
    }
}

pub(crate) const fn yes(owner: PersonId, version: Version) -> Answered {
    Answered {
        owner,
        version,
        answer: Answer::Yes,
    }
}

pub(crate) const fn lost(successor: Option<PersonId>) -> OwnerAccess {
    OwnerAccess::Lost { successor }
}

impl Factory {
    /// An issue with an approved goal and map change, in a product that is deployed. Its builds
    /// make one part for each name, and a repo can have several.
    pub(crate) fn new(parts: &[&str]) -> Self {
        let parts: Vec<Repo> = parts.iter().map(|name| repo(name)).collect();
        let repos: Vec<Repo> = BTreeSet::from_iter(parts.clone()).into_iter().collect();
        let commits = repos
            .iter()
            .cloned()
            .zip((1..).map(commit))
            .collect::<Commits>();
        Self {
            parts,
            issue: Issue {
                state: IssueState::Plan,
                attempt: 1,
                failures: 0,
                returns: 0,
                owner: ADA,
                owner_access: OwnerAccess::Kept,
                covers: BTreeSet::from([criterion("sums", 1)]),
                repos,
                blocked_by: BTreeSet::new(),
                goal: Some(Goal {
                    version: version("goal"),
                    interface: version("interface"),
                    owners: Owners::new(ADA, []),
                    answers: vec![yes(ADA, version("goal"))],
                }),
                map: MapApproval {
                    planned: Some(version("map")),
                    owners: Owners::new(ADA, [BOB]),
                    answers: vec![yes(ADA, version("map")), yes(BOB, version("map"))],
                },
                merge_answers: Vec::new(),
                builder: Builder::Factory,
                proving: Proving::HiddenChecks,
                deployed: true,
                paused: false,
                undecided: false,
                retried: BTreeSet::new(),
                faults: BTreeMap::new(),
                runs: Vec::new(),
            },
            world: World {
                now: Moment(100),
                main: Main {
                    commits,
                    busy: BTreeSet::new(),
                },
                seen: BTreeMap::new(),
            },
            surprises: Vec::new(),
            fault: Fault::Change,
            launched: Vec::new(),
            asked: Vec::new(),
            unanswered: BTreeSet::new(),
            next_commit: 100,
        }
    }

    /// The repo of the product has its own checks, and there are no hidden ones.
    pub(crate) fn with_repo_checks(mut self) -> Self {
        self.issue.proving = Proving::RepoChecks { planned_for: None };
        self
    }

    /// A criterion gets another meaning.
    pub(crate) fn change_meaning(&mut self) {
        let revise = |covered: &Covered| match covered {
            Covered::Criterion { id, revision } => criterion(id, revision.saturating_add(1)),
            Covered::Promise { .. } => covered.clone(),
        };
        self.issue.covers = self.issue.covers.iter().map(revise).collect();
    }

    pub(crate) fn next(&self) -> Step {
        next_step(&self.issue, &self.world)
    }

    /// Does steps until one is wanted, and returns that one without doing it.
    pub(crate) fn run_until(&mut self, wanted: impl Fn(&Step) -> bool) -> Step {
        for _ in 0..500_u16 {
            let step = self.next();
            if wanted(&step) {
                return step;
            }
            self.carry_out(step);
        }
        panic!("the issue got nowhere: {:#?}", self.issue)
    }

    /// Stops when the gate of this state is open, before the issue moves on.
    pub(crate) fn at_open_gate(mut self, state: IssueState) -> Self {
        let next = state.next().expect("a closed issue has no gate");
        self.run_until(|step| *step == Step::Advance(next));
        assert_eq!(self.issue.state, state);
        self
    }

    pub(crate) fn carry_out(&mut self, step: Step) {
        match step {
            Step::Wait => self.finish_outside(),
            Step::Start(job) => self.save(job),
            Step::Launch(launch) => {
                let id = launch.run();
                self.launched.push(self.job(id));
                self.world.seen.insert(id, Seen::Running);
            }
            Step::MarkStarted(id) => self.set(id, Status::Started),
            Step::End(id, outcome) => self.set(id, Status::Ended(outcome)),
            Step::Remove(id) => {
                self.world.seen.remove(&id);
            }
            Step::Ask(question) => self.ask(question),
            Step::GiveTo(person) => {
                self.issue.owner = person;
                self.issue.owner_access = OwnerAccess::Kept;
            }
            Step::Advance(state) => self.issue.state = state,
            Step::Back { to, blame } => {
                self.issue.state = to;
                self.issue.attempt = self.issue.attempt.saturating_add(1);
                self.issue.returns = self.issue.returns.saturating_add(1);
                if blame == Blame::Build {
                    self.issue.failures = self.issue.failures.saturating_add(1);
                }
            }
        }
    }

    pub(crate) fn save(&mut self, job: Job) {
        let number = u128::try_from(self.issue.runs.len()).expect("a small number");
        let basis = self.issue.basis();
        if job == Job::Plan
            && let Proving::RepoChecks { planned_for } = &mut self.issue.proving
        {
            *planned_for = Some(basis);
        }
        self.issue.runs.push(Run {
            id: RunId::new(number.saturating_add(1)),
            attempt: Some(self.issue.attempt),
            place: job.place(),
            job,
            status: Status::Asked,
            expires_at: Moment(1000),
            main: Commits::new(),
        });
    }

    pub(crate) fn landings(&self) -> Vec<Landing> {
        self.launched
            .iter()
            .filter_map(|job| {
                if let Job::Land(landing) = job {
                    Some(landing.clone())
                } else {
                    None
                }
            })
            .collect()
    }

    pub(crate) fn save_question(&mut self, run: RunId) {
        self.unanswered.insert(run);
        self.issue.undecided = true;
    }

    pub(crate) fn answer(&mut self) {
        self.issue.retried.append(&mut self.unanswered);
        self.issue.undecided = false;
    }

    fn ask(&mut self, question: Question) {
        if let Question::Approve(Unapproved {
            approval,
            version,
            owners,
        }) = &question
        {
            let answers = match approval {
                Approval::Merge => &mut self.issue.merge_answers,
                Approval::MapChange => &mut self.issue.map.answers,
                Approval::Goal => &mut self.issue.goal.as_mut().expect("it has a goal").answers,
            };
            answers.extend(owners.iter().map(|owner| yes(*owner, version.clone())));
        } else if let Question::WhoWasWrong(check) = question {
            self.issue.faults.insert(check, self.fault);
        } else {
            panic!("nobody can help here: {question:#?}");
        }
        self.asked.push(question);
    }

    fn job(&self, id: RunId) -> Job {
        self.issue.run(id).expect("the run is saved").job.clone()
    }

    fn set(&mut self, id: RunId, status: Status) {
        let mut runs = self.issue.runs.iter_mut();
        let run = runs.find(|run| run.id == id).expect("the run is saved");
        run.status = status;
    }

    fn finish_outside(&mut self) {
        let running: Vec<RunId> = self
            .world
            .seen
            .iter()
            .filter(|(_, seen)| **seen == Seen::Running)
            .map(|(id, _)| *id)
            .collect();
        assert!(
            !running.is_empty(),
            "it waits for nothing: {:#?}",
            self.issue
        );
        for id in running {
            let job = self.job(id);
            let outcome = self.outcome(&job);
            self.world.seen.insert(id, Seen::Finished(outcome));
        }
    }

    /// The code host moves main only from the commit that the landing names.
    fn land(&mut self, landing: &Landing) -> Outcome {
        let main = self.world.main.commits.get_mut(&landing.repo);
        match main.filter(|main| **main == landing.base) {
            Some(main) => {
                main.clone_from(&landing.head);
                Outcome::Passed(Output::Landed(landing.head.clone()))
            }
            None => Outcome::Broken(Cause::Refused),
        }
    }

    /// Another issue lands.
    pub(crate) fn move_main(&mut self, repo: Repo) {
        let commit = self.new_commit();
        self.world.main.commits.insert(repo, commit);
    }

    /// Does the work of a run, and says how it ended.
    pub(crate) fn outcome(&mut self, job: &Job) -> Outcome {
        if let Some(index) = self
            .surprises
            .iter()
            .position(|(is_meant, _)| is_meant(job))
        {
            return self.surprises.remove(index).1;
        }
        Outcome::Passed(match job {
            Job::Plan | Job::TryChecks { .. } | Job::Review { .. } | Job::LiveCheck => {
                Output::Nothing
            }
            Job::WriteChecks { .. } => Output::Checks(self.new_commit()),
            Job::Build { .. } => self.make(self.parts.clone()),
            Job::Combine { intent, .. } => {
                let edits = self.issue.edits(*intent).into_iter();
                self.make(edits.map(|edit| edit.difference().repo.clone()).collect())
            }
            // Main has a part of the map change as soon as a part of the change landed.
            Job::Check { .. } | Job::Compare { .. } if self.issue.has_landed() => Output::Map(None),
            Job::Check { .. } | Job::Compare { .. } => Output::Map(self.issue.map.planned.clone()),
            Job::Land(landing) => return self.land(landing),
        })
    }

    fn make(&mut self, parts: Vec<Repo>) -> Output {
        let parts = parts.into_iter();
        Output::Built(parts.map(|repo| part(repo, self.new_commit())).collect())
    }

    fn new_commit(&mut self) -> CommitHash {
        self.next_commit = self.next_commit.saturating_add(1);
        commit(self.next_commit)
    }
}
