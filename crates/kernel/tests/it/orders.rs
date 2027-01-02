//! Explores every order of events around one issue. Core, the workers and the code host are
//! small fakes, and every decision comes from the real functions of the kernel.

use std::{collections::BTreeMap, mem, num::NonZero, thread::available_parallelism};

use kernel::{
    actors::Caller,
    gates::Gap,
    ids::{PersonId, RunId},
    issues::{Builder, Fault, Issue, IssueState, OwnerAccess, Proving},
    repos::{Change, Repo},
    runs::{
        Cause, Job, Landing, Moment, NotAccepted, Outcome, Output, Place, Purpose, Run, Status,
    },
    steps::{Blame, Launch, Question, Seen, Step, World, claim, next_step},
};
use stateright::{Checker as _, CheckerBuilder, HasDiscoveries, Model, Property};

use crate::factory::{ADA, BOB, Factory, lost};

const LOST_CLAIM: &str = "a worker that lost its claim writes nothing";
const CHECKED_COMMIT: &str = "only a commit that passed its checks lands";
const CHECKED_MAIN: &str = "a commit lands on the main that it was checked on";
const CHECKED_EVERY_MAIN: &str = "core sends only what was checked on the main of every repo";
const NO_STRANGER: &str = "core starts nothing for an owner without access";
const WAITS: &str = "nothing starts before the answer to a question";
const GOES_ON: &str = "a build after a question has the base and the commits of the one that asked";
const LANDS_ONCE: &str = "nothing lands twice";
const ASKS_FIRST: &str = "after a failed check nothing starts, and a person says who was wrong";
const SAYS_WHY: &str = "an issue that goes back to its builder says why";
const STAYS_FAILED: &str = "nothing lands in an attempt whose required checks failed";
const NEW_MEANING: &str = "nothing lands that was planned, built or checked for an older meaning";
const LEAVES_MAIN: &str = "a new attempt starts without the old change on main";

/// The decisions of the kernel. A test for a planted mistake replaces one of them.
#[derive(Clone, Copy)]
struct Rules {
    next_step: fn(&Issue, &World) -> Step,
    hand_in: fn(&Run, Caller, Moment, &Outcome) -> Result<(), NotAccepted>,
}

const KERNEL: Rules = Rules {
    next_step,
    hand_in: Run::hand_in,
};

struct Orders {
    rules: Rules,
    builder: Builder,
    /// The repo of each part.
    parts: &'static [&'static str],
    /// How many troubles one issue can meet.
    troubles: u8,
    has_hidden_checks: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct State {
    factory: Factory,
    core: Core,
    troubles: u8,
    /// A result was saved for a run that was over.
    wrote_late: bool,
    /// The newest run when a criterion got another meaning.
    last_before_new_meaning: Option<RunId>,
}

/// What core holds in memory. A restart forgets it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
enum Core {
    Idle,
    /// The world can change before core uses what it saw.
    Looked(World),
    Sending(Launch),
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum Event {
    Look,
    /// Decides and saves in one transaction.
    Decide,
    Send,
    Restart,
    Claim(PersonId),
    /// A worker, a pod or the code host is done. A worker can say so again and again.
    Finish(RunId),
    Resume,
    Answer,
    /// The owner says who was wrong when this check failed.
    Blame(RunId, Fault),
    /// Somebody gives the owner their access back.
    OwnerReturns,
    Trouble(Trouble),
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum Trouble {
    Fail(RunId, Outcome),
    Ask(RunId),
    /// The pod is gone, or core stopped while it combined commits.
    Lose(RunId),
    ClaimsExpire,
    /// Another issue lands.
    MainMoves(Repo),
    /// A person gives a criterion another meaning.
    MeaningChanges,
    Pause,
    /// The owner of the issue loses access to the product. This person takes over.
    OwnerLeaves(Option<PersonId>),
}

impl Model for Orders {
    type State = State;
    type Action = Event;

    fn init_states(&self) -> Vec<State> {
        let mut factory = Factory::new(self.parts);
        if !self.has_hidden_checks {
            factory = factory.with_repo_checks();
        }
        factory.issue.builder = self.builder;
        let mut factory = factory.at_open_gate(IssueState::Plan);
        factory.issue.state = IssueState::Build;
        factory.world.seen.clear();
        vec![State {
            factory,
            core: Core::Idle,
            troubles: self.troubles,
            wrote_late: false,
            last_before_new_meaning: None,
        }]
    }

    fn actions(&self, state: &State, events: &mut Vec<Event>) {
        let Factory { issue, world, .. } = &state.factory;
        match state.core {
            Core::Idle => events.push(Event::Look),
            Core::Looked(_) => events.extend([Event::Decide, Event::Restart]),
            Core::Sending(_) => events.extend([Event::Send, Event::Restart]),
        }
        if issue.builder == Builder::Claim && claim(issue, &world.main).is_ok() {
            // To swap the two workers changes nothing until Ada, who owns the issue, loses it.
            // A claim of somebody else is still tried then, after a lost one.
            let workers = if issue.runs.iter().any(is_local) {
                &[ADA, BOB][..]
            } else {
                &[ADA]
            };
            events.extend(workers.iter().copied().map(Event::Claim));
        }
        events.extend(state.at_work().map(|run| Event::Finish(run.id)));
        if issue.paused {
            events.push(Event::Resume);
        }
        if issue.undecided {
            if !state.factory.unanswered.is_empty() {
                events.push(Event::Answer);
            }
            let checks = issue.runs.iter().filter(|run| state.is_unanswered(run));
            events.extend(checks.flat_map(|run| {
                [Fault::Change, Fault::Checks].map(|fault| Event::Blame(run.id, fault))
            }));
        }
        if issue.owner_access == lost(None) {
            events.push(Event::OwnerReturns);
        }
        if state.troubles > 0 && issue.state != IssueState::Closed {
            events.extend(state.possible_troubles().map(Event::Trouble));
            // With hidden checks another trouble never follows, which keeps the model small.
            if !self.has_hidden_checks || state.troubles == 1 {
                events.push(Event::Trouble(Trouble::MeaningChanges));
            }
        }
    }

    fn next_state(&self, last: &State, event: Event) -> Option<State> {
        let mut state = last.clone();
        let issue = &mut state.factory.issue;
        match event {
            Event::Look => state.core = Core::Looked(state.factory.world.clone()),
            Event::Decide => state.decide(&self.rules),
            Event::Send => state.send(),
            Event::Restart => state.core = Core::Idle,
            Event::Claim(person) => state.claim(person),
            Event::Finish(id) => return state.finish(&self.rules, id, None),
            Event::Resume => issue.paused = false,
            Event::Answer => state.factory.answer(),
            Event::Blame(check, fault) => {
                issue.faults.insert(check, fault);
                issue.undecided = false;
            }
            Event::OwnerReturns => issue.owner_access = OwnerAccess::Kept,
            Event::Trouble(trouble) => {
                state.troubles = state.troubles.saturating_sub(1);
                match trouble {
                    Trouble::Fail(id, outcome) => {
                        return state.finish(&self.rules, id, Some(outcome));
                    }
                    Trouble::Ask(id) => return state.ask(id),
                    Trouble::Lose(id) => drop(state.factory.world.seen.remove(&id)),
                    Trouble::ClaimsExpire => state.factory.world.now = state.later(),
                    Trouble::MainMoves(repo) => state.factory.move_main(repo),
                    Trouble::MeaningChanges => {
                        state.last_before_new_meaning = issue.runs.last().map(|run| run.id);
                        state.factory.change_meaning();
                    }
                    Trouble::Pause => issue.paused = true,
                    Trouble::OwnerLeaves(next) => issue.owner_access = lost(next),
                }
            }
        }
        Some(state)
    }

    fn properties(&self) -> Vec<Property<Self>> {
        [
            Property::<Self>::always(LOST_CLAIM, |_, state| !state.wrote_late),
            Property::<Self>::always(CHECKED_COMMIT, |_, state| {
                state
                    .landed()
                    .all(|(_, landing)| state.has_check(landing, |_, _| true))
            }),
            Property::<Self>::always(CHECKED_MAIN, |_, state| {
                state.landed().all(|(_, landing)| {
                    state.has_check(landing, |change, landed| {
                        change.after(landed).get(&landing.repo) == Some(&landing.base)
                    })
                })
            }),
            Property::<Self>::always(CHECKED_EVERY_MAIN, |model, state| {
                state.sends_what_was_checked(&model.rules)
            }),
            Property::<Self>::always(NEW_MEANING, |model, state| {
                state.sends_what_was_made_for_this_meaning(&model.rules)
            }),
            Property::<Self>::always(NO_STRANGER, |model, state| {
                state.factory.issue.owner_access == OwnerAccess::Kept
                    || state
                        .next_job(&model.rules)
                        .is_none_or(|job| job.place() == Place::Core && job.runs_while_held())
            }),
            Property::<Self>::always(WAITS, |model, state| {
                !state.factory.issue.undecided || state.starts_nothing(&model.rules)
            }),
            Property::<Self>::always(GOES_ON, |_, state| state.goes_on()),
            Property::<Self>::always(LANDS_ONCE, |_, state| state.nothing_lands_twice()),
            Property::<Self>::always(ASKS_FIRST, |model, state| {
                state.asks_who_was_wrong(&model.rules)
            }),
            Property::<Self>::always(SAYS_WHY, |model, state| {
                let step = state.next_step(&model.rules);
                let to = IssueState::Build;
                !matches!(step, Step::Back { to: next, .. } if next == to)
                    || !state.factory.issue.setbacks().is_empty()
            }),
            Property::<Self>::always(STAYS_FAILED, |model, state| {
                !state.has_failed_landing() || state.takes_it_out_or_goes_back(&model.rules)
            }),
            Property::<Self>::always("one worker builds at a time", |_, state| {
                let is_building =
                    |run: &&Run| run.is_open() && matches!(run.job, Job::Build { .. });
                state.factory.issue.runs.iter().filter(is_building).count() <= 1
            }),
            Property::<Self>::always(
                "core decides to start only live checks and reverts while paused",
                |model, state| {
                    !state.factory.issue.paused || state.starts_nothing_new(&model.rules)
                },
            ),
            Property::<Self>::always(LEAVES_MAIN, |_, state| {
                let attempt = Some(state.factory.issue.attempt);
                state
                    .on_main()
                    .iter()
                    .all(|(run, _)| run.attempt == attempt)
            }),
            Property::<Self>::always(
                "a closed issue passed its live check after all of it landed",
                |_, state| state.factory.issue.state != IssueState::Closed || state.is_live(),
            ),
            Property::<Self>::always("an issue never waits for nothing", |model, state| {
                !state.is_stuck(&model.rules)
            }),
        ]
        .into_iter()
        .chain(endings())
        .collect()
    }
}

/// What the model has to reach, or its rules prove nothing.
fn endings() -> [Property<Orders>; 8] {
    [
        Property::<Orders>::sometimes("an issue closes after a lost build", |_, state| {
            state.closed_after(|run| {
                matches!(run.job, Job::Build { .. })
                    && (run.status == ended(Cause::TimedOut) || run.status == ended(Cause::Lost))
            })
        }),
        Property::<Orders>::sometimes(
            "an issue closes after main moved under a landing",
            |_, state| state.closed_after(|run| run.status == ended(Cause::Refused)),
        ),
        Property::<Orders>::sometimes("an issue closes after a question", |_, state| {
            state.closed_after(|run| state.unfinished(run).is_some())
        }),
        Property::<Orders>::sometimes(
            "an issue closes after required checks failed",
            |_, state| state.closed_after(is_failed_landing),
        ),
        Property::<Orders>::sometimes("an issue closes for its new owner", |_, state| {
            state.factory.issue.owner == BOB && state.factory.issue.state == IssueState::Closed
        }),
        Property::<Orders>::sometimes("an issue closes after wrong checks", |model, state| {
            if !model.has_hidden_checks {
                return true;
            }
            let faults = &state.factory.issue.faults;
            state.closed_after(|run| faults.get(&run.id) == Some(&Fault::Checks))
        }),
        Property::<Orders>::sometimes("an issue closes after a new meaning", |_, state| {
            state.closed_after(|run| Some(run.id) == state.last_before_new_meaning)
        }),
        Property::<Orders>::sometimes("an issue closes after a revert", |_, state| {
            state.closed_after(|run| {
                landing(run).is_some_and(|landing| landing.purpose == Purpose::Revert)
            })
        }),
    ]
}

impl State {
    fn decide(&mut self, rules: &Rules) {
        let Core::Looked(world) = mem::replace(&mut self.core, Core::Idle) else {
            return;
        };
        match (rules.next_step)(&self.factory.issue, &world) {
            Step::Wait => {}
            Step::Launch(launch) => self.core = Core::Sending(launch),
            Step::Ask(Question::Help(gap)) => self.help(&gap),
            Step::Ask(Question::WhoWasWrong(_)) => self.factory.issue.undecided = true,
            step @ (Step::Start(_)
            | Step::MarkStarted(_)
            | Step::End(..)
            | Step::Remove(_)
            | Step::Ask(Question::Approve(_))
            | Step::GiveTo(_)
            | Step::Advance(_)
            | Step::Back { .. }) => self.factory.carry_out(step),
        }
    }

    /// The name of a pod or a landing comes from its run, so a second one does not start.
    fn send(&mut self) {
        if let Core::Sending(launch) = mem::replace(&mut self.core, Core::Idle)
            && !self.factory.world.seen.contains_key(&launch.run())
        {
            self.factory.carry_out(Step::Launch(launch));
        }
    }

    /// A person looks at the problem and lets the factory try again.
    fn help(&mut self, gap: &Gap) {
        let issue = &mut self.factory.issue;
        if let Gap::Failed(id) | Gap::Stuck(id) = gap {
            issue.retried.insert(*id);
        } else {
            issue.failures = 0;
            issue.returns = 0;
        }
    }

    fn claim(&mut self, person: PersonId) {
        let expires_at = self.later();
        let Factory { issue, world, .. } = &self.factory;
        if let Ok(job) = claim(issue, &world.main) {
            self.factory.save(job);
        }
        if let Some(run) = self.factory.issue.runs.last_mut() {
            run.place = Place::Local(person);
            run.status = Status::Started;
            run.expires_at = expires_at;
        }
    }

    /// None when the kernel refuses the result, because nothing changes then.
    fn finish(mut self, rules: &Rules, id: RunId, surprise: Option<Outcome>) -> Option<Self> {
        let run = self.factory.issue.run(id)?.clone();
        let outcome = surprise.unwrap_or_else(|| self.factory.outcome(&run.job));
        if let Place::Local(person) = run.place {
            let now = self.factory.world.now;
            (rules.hand_in)(&run, Caller::Geo(person), now, &outcome).ok()?;
            self.wrote_late |= !run.is_open() || run.expires_at <= now;
            self.factory.carry_out(Step::End(id, outcome));
        } else {
            self.factory.world.seen.insert(id, Seen::Finished(outcome));
        }
        Some(self)
    }

    fn ask(mut self, id: RunId) -> Option<Self> {
        let run = self.factory.issue.run(id)?;
        let caller = match run.place {
            Place::Local(person) => Caller::Geo(person),
            Place::Pod | Place::Core => Caller::Run(id),
        };
        run.ask(caller, self.factory.world.now).ok()?;
        self.factory.save_question(id);
        Some(self)
    }

    const fn later(&self) -> Moment {
        Moment(self.factory.world.now.0.saturating_add(1))
    }

    /// Runs that can still answer. A person who lost a claim does not know it.
    fn at_work(&self) -> impl Iterator<Item = &Run> {
        let Factory { issue, world, .. } = &self.factory;
        issue
            .runs
            .iter()
            .filter(|run| is_local(run) || world.seen.get(&run.id) == Some(&Seen::Running))
    }

    fn possible_troubles(&self) -> impl Iterator<Item = Trouble> {
        let Factory { issue, world, .. } = &self.factory;
        let failures = self.at_work().flat_map(|run| {
            [Outcome::Failed, Outcome::WrongCheck]
                .into_iter()
                .filter(|outcome| run.accept(outcome).is_ok())
                .map(|outcome| Trouble::Fail(run.id, outcome))
        });
        let questions = self
            .at_work()
            .filter(|run| run.is_open() && matches!(run.job, Job::Build { .. }))
            .filter(|run| !self.factory.unanswered.contains(&run.id))
            .map(|run| Trouble::Ask(run.id));
        let losses = self
            .at_work()
            .filter(|run| run.is_open() && !is_local(run) && run.job.facts().can_be_stopped)
            .map(|run| Trouble::Lose(run.id));
        let has_claim = issue
            .runs
            .iter()
            .any(|run| run.is_open() && is_local(run) && run.expires_at > world.now);
        failures
            .chain(questions)
            .chain(losses)
            .chain(has_claim.then_some(Trouble::ClaimsExpire))
            .chain(issue.repos.iter().cloned().map(Trouble::MainMoves))
            .chain((!issue.paused).then_some(Trouble::Pause))
            .chain(
                [None, Some(BOB)]
                    .into_iter()
                    .filter(|_| issue.owner == ADA && issue.owner_access == OwnerAccess::Kept)
                    .map(Trouble::OwnerLeaves),
            )
    }

    /// The runs that moved main, from old to new, as the code host knows them.
    fn landed(&self) -> impl Iterator<Item = (&Run, &Landing)> {
        let Factory { issue, world, .. } = &self.factory;
        issue.runs.iter().filter_map(|run| {
            let is_landed = matches!(
                world.seen.get(&run.id),
                Some(Seen::Finished(Outcome::Passed(_)))
            );
            landing(run)
                .filter(|_| is_landed)
                .map(|landing| (run, landing))
        })
    }

    /// The landings of a change that did not come out again.
    fn on_main(&self) -> Vec<(&Run, &Landing)> {
        let mut on_main: Vec<(&Run, &Landing)> = Vec::new();
        for (run, landing) in self.landed() {
            match landing.purpose {
                Purpose::Change => on_main.push((run, landing)),
                Purpose::Revert => drop(on_main.pop()),
            }
        }
        on_main
    }

    /// The changes that passed the newest hidden checks of their time, or whose map was compared.
    fn checked(&self) -> Vec<&Change> {
        let mut newest = None;
        let mut checked = Vec::new();
        for run in &self.factory.issue.runs {
            match (&run.job, &run.status) {
                (_, Status::Ended(Outcome::Passed(Output::Checks(written)))) => {
                    newest = Some(written);
                }
                (Job::Check { change, checks }, Status::Ended(Outcome::Passed(_)))
                    if newest == Some(checks) =>
                {
                    checked.push(change);
                }
                (Job::Compare { change }, Status::Ended(Outcome::Passed(_))) => {
                    checked.push(change);
                }
                _ => {}
            }
        }
        checked
    }

    /// A revert lands without a check, because a broken main cannot wait for one.
    ///
    /// `is_right_main` gets a checked change, and how many of its parts land before this one.
    fn has_check(&self, landing: &Landing, is_right_main: impl Fn(&Change, usize) -> bool) -> bool {
        landing.purpose == Purpose::Revert
            || self.checked().into_iter().any(|change| {
                let mut parts = change.parts.iter();
                let landed = parts
                    .position(|part| (&part.repo, &part.commit) == (&landing.repo, &landing.head));
                landed.is_some_and(|landed| is_right_main(change, landed))
            })
    }

    /// The landing that core sends next, with the world that it saw.
    fn next_landing(&self, rules: &Rules) -> Option<(Landing, &World)> {
        let Core::Looked(world) = &self.core else {
            return None;
        };
        let step = (rules.next_step)(&self.factory.issue, world);
        if let Step::Launch(Launch::Land { landing, .. }) = step {
            Some((landing, world))
        } else {
            None
        }
    }

    /// The code host guards only the repo that lands, so core has to compare the others.
    fn sends_what_was_checked(&self, rules: &Rules) -> bool {
        self.next_landing(rules).is_none_or(|(landing, world)| {
            self.has_check(&landing, |change, landed| {
                change.after(landed) == world.main.commits
            })
        })
    }

    /// After a part landed, the rest follows as it was planned.
    fn sends_what_was_made_for_this_meaning(&self, rules: &Rules) -> bool {
        let issue = &self.factory.issue;
        let Some((landing, _)) = self.next_landing(rules) else {
            return true;
        };
        let is_newer = |run: &Run| Some(run.id) > self.last_before_new_meaning;
        let newest_is_newer = |is_meant: fn(&Job) -> bool| {
            let mut ours = issue.runs.iter().rev();
            ours.find(|run| run.attempt == Some(issue.attempt) && is_meant(&run.job))
                .is_some_and(is_newer)
        };
        landing.purpose == Purpose::Revert
            || issue.has_landed()
            || issue.run(landing.proof).is_some_and(is_newer)
                && newest_is_newer(|job| matches!(job, Job::Build { .. }))
                && newest_is_newer(|job| matches!(job, Job::Review { .. }))
    }

    fn nothing_lands_twice(&self) -> bool {
        let parts = &self.factory.parts;
        let mut on_main: usize = 0;
        self.landed().all(|(_, landing)| {
            let part = match landing.purpose {
                Purpose::Change => {
                    on_main = on_main.saturating_add(1);
                    parts.get(on_main.saturating_sub(1))
                }
                Purpose::Revert => {
                    on_main = on_main.saturating_sub(1);
                    parts.get(on_main)
                }
            };
            part == Some(&landing.repo)
        })
    }

    /// Its hidden checks failed, and nobody said who was wrong.
    fn is_unanswered(&self, run: &Run) -> bool {
        let issue = &self.factory.issue;
        matches!(run.job, Job::Check { .. })
            && run.status == Status::Ended(Outcome::Failed)
            && !issue.faults.contains_key(&run.id)
            && !issue.retried.contains(&run.id)
    }

    /// While a part of the change is on main, core asks for help instead.
    fn asks_who_was_wrong(&self, rules: &Rules) -> bool {
        let issue = &self.factory.issue;
        let mut runs = issue.runs.iter();
        let is_answered = !runs.any(|run| self.is_unanswered(run));
        let mut ours = issue
            .runs
            .iter()
            .filter(|run| run.attempt == Some(issue.attempt));
        let is_blamed =
            ours.any(|run| issue.faults.contains_key(&run.id) && !issue.retried.contains(&run.id));
        if issue.has_landed() || is_answered && !is_blamed {
            return true;
        }
        let next = self.next_step(rules);
        let goes_on = matches!(next, Step::Start(_) | Step::Launch(_) | Step::Advance(_));
        !goes_on && (is_answered || !matches!(next, Step::Back { .. }))
    }

    fn has_failed_landing(&self) -> bool {
        let issue = &self.factory.issue;
        issue
            .runs
            .iter()
            .any(|run| run.attempt == Some(issue.attempt) && is_failed_landing(run))
    }

    fn takes_it_out_or_goes_back(&self, rules: &Rules) -> bool {
        let is_revert = |job: Job| match job {
            Job::Combine { intent, .. } => intent.purpose() == Purpose::Revert,
            Job::Land(landing) => landing.purpose == Purpose::Revert,
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Compare { .. }
            | Job::Review { .. }
            | Job::LiveCheck => false,
        };
        self.next_job(rules).is_none_or(is_revert)
            && !matches!(self.next_step(rules), Step::Advance(_))
    }

    fn is_live(&self) -> bool {
        let issue = &self.factory.issue;
        let on_main = self.on_main();
        let is_checked = |run: &Run| {
            run.job == Job::LiveCheck
                && matches!(run.status, Status::Ended(Outcome::Passed(_)))
                && on_main.iter().all(|(landed, _)| landed.id < run.id)
        };
        on_main.len() == self.factory.parts.len() && issue.runs.iter().any(is_checked)
    }

    fn next_step(&self, rules: &Rules) -> Step {
        (rules.next_step)(&self.factory.issue, &self.factory.world)
    }

    /// The job that core starts next, inside or outside.
    fn next_job(&self, rules: &Rules) -> Option<Job> {
        match self.next_step(rules) {
            Step::Start(job) => Some(job),
            Step::Launch(launch) => {
                let run = self.factory.issue.run(launch.run());
                run.map(|run| run.job.clone())
            }
            Step::Wait
            | Step::MarkStarted(_)
            | Step::End(..)
            | Step::Remove(_)
            | Step::Ask(_)
            | Step::GiveTo(_)
            | Step::Advance(_)
            | Step::Back { .. } => None,
        }
    }

    fn unfinished(&self, run: &Run) -> Option<Change> {
        if let Job::Build { base, .. } = &run.job
            && let Status::Ended(Outcome::Passed(Output::Built(parts))) = &run.status
            && self.factory.issue.retried.contains(&run.id)
        {
            Some(Change {
                base: base.clone(),
                parts: parts.clone(),
            })
        } else {
            None
        }
    }

    fn starts_nothing(&self, rules: &Rules) -> bool {
        let Factory { issue, world, .. } = &self.factory;
        self.next_job(rules).is_none() && claim(issue, &world.main).is_err()
    }

    /// Commits with the wrong base would look as if they were made on a newer main.
    fn goes_on(&self) -> bool {
        let mut asked = BTreeMap::new();
        self.factory.issue.runs.iter().all(|run| {
            let Job::Build { base, start } = &run.job else {
                return true;
            };
            let goes_on = asked
                .get(&run.attempt)
                .map_or(base == start, |left: &Change| {
                    (&left.base, &left.head()) == (base, start)
                });
            if let Some(left) = self.unfinished(run) {
                asked.insert(run.attempt, left);
            }
            goes_on
        })
    }

    fn starts_nothing_new(&self, rules: &Rules) -> bool {
        self.next_job(rules).is_none_or(|job| match job {
            Job::LiveCheck => true,
            Job::Combine { intent, .. } => intent.purpose() == Purpose::Revert,
            Job::Land(landing) => landing.purpose == Purpose::Revert,
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Compare { .. }
            | Job::Review { .. } => false,
        })
    }

    fn is_stuck(&self, rules: &Rules) -> bool {
        let Factory { issue, world, .. } = &self.factory;
        issue.state != IssueState::Closed
            && !issue.paused
            && !issue.undecided
            && issue.owner_access != lost(None)
            && !self.at_work().any(Run::is_open)
            && self.next_step(rules) == Step::Wait
            && claim(issue, &world.main).is_err()
    }

    fn closed_after(&self, happened: impl Fn(&Run) -> bool) -> bool {
        let Factory { issue, .. } = &self.factory;
        issue.state == IssueState::Closed && issue.runs.iter().any(happened)
    }
}

const fn is_local(run: &Run) -> bool {
    matches!(run.place, Place::Local(_))
}

const fn landing(run: &Run) -> Option<&Landing> {
    if let Job::Land(landing) = &run.job {
        Some(landing)
    } else {
        None
    }
}

fn is_failed_landing(run: &Run) -> bool {
    run.status == Status::Ended(Outcome::Failed)
        && landing(run).is_some_and(|landing| landing.purpose == Purpose::Change)
}

const fn ended(cause: Cause) -> Status {
    Status::Ended(Outcome::Broken(cause))
}

const POGGLE: Orders = Orders {
    rules: KERNEL,
    builder: Builder::Claim,
    parts: &["poggle"],
    troubles: 2,
    has_hidden_checks: true,
};

/// A product that proves its changes with the checks of its own repo.
const GEONOSIS: Orders = Orders {
    parts: &["geonosis"],
    has_hidden_checks: false,
    ..POGGLE
};

fn explore(orders: Orders) -> CheckerBuilder<Orders> {
    orders
        .checker()
        .threads(available_parallelism().map_or(1, NonZero::get))
}

#[test]
fn the_rules_hold_for_one_repo_and_any_two_troubles() {
    explore(POGGLE).spawn_bfs().join().assert_properties();
}

#[test]
fn the_rules_hold_for_two_repos_and_any_trouble() {
    explore(Orders {
        parts: &["api", "web", "api"],
        troubles: 1,
        ..POGGLE
    })
    .spawn_bfs()
    .join()
    .assert_properties();
}

#[test]
fn the_rules_hold_for_two_parts_in_one_repo_and_any_trouble() {
    explore(Orders {
        parts: &["poggle", "poggle"],
        troubles: 1,
        ..POGGLE
    })
    .spawn_bfs()
    .join()
    .assert_properties();
}

/// The checker has to find a planted mistake through the rule that it breaks.
fn finds(mistake: Rules, rule: &'static str) {
    finds_in(
        Orders {
            rules: mistake,
            ..POGGLE
        },
        rule,
    );
}

fn finds_in(orders: Orders, rule: &'static str) {
    explore(orders)
        .finish_when(HasDiscoveries::AnyOf([rule].into()))
        .spawn_bfs()
        .join()
        .assert_any_discovery(rule);
}

#[test]
fn the_rules_hold_when_core_starts_the_builder() {
    explore(Orders {
        builder: Builder::Factory,
        ..POGGLE
    })
    .spawn_bfs()
    .join()
    .assert_properties();
}

#[test]
fn the_rules_hold_without_hidden_checks() {
    explore(GEONOSIS).spawn_bfs().join().assert_properties();
}

#[test]
fn the_rules_hold_without_hidden_checks_in_two_repos() {
    explore(Orders {
        parts: &["api", "web"],
        troubles: 1,
        ..GEONOSIS
    })
    .spawn_bfs()
    .join()
    .assert_properties();
}

#[test]
fn a_change_whose_map_nobody_compared_is_found() {
    // A review counts as the comparison too.
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        let mut added = Vec::new();
        for run in &issue.runs {
            if let Job::Review { change } = &run.job
                && matches!(run.status, Status::Ended(Outcome::Passed(_)))
            {
                let mut compared = run.clone();
                compared.job = Job::Compare {
                    change: change.clone(),
                };
                let map = issue.map.planned.clone();
                compared.status = Status::Ended(Outcome::Passed(Output::Map(map)));
                added.push(compared);
            }
        }
        issue.runs.extend(added);
        next_step(&issue, world)
    };
    finds_in(
        Orders {
            rules: Rules {
                next_step,
                ..KERNEL
            },
            ..GEONOSIS
        },
        CHECKED_COMMIT,
    );
}

#[test]
fn a_plan_for_an_older_meaning_is_found() {
    // Core does not look at what the plan was made for.
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        issue.proving = Proving::RepoChecks {
            planned_for: Some(issue.basis()),
        };
        next_step(&issue, world)
    };
    finds_in(
        Orders {
            rules: Rules {
                next_step,
                ..KERNEL
            },
            ..GEONOSIS
        },
        NEW_MEANING,
    );
}

#[test]
fn a_lost_claim_that_still_writes_is_found() {
    let hand_in = |run: &Run, caller, now, outcome: &Outcome| {
        if run.status == ended(Cause::TimedOut) {
            let mut run = run.clone();
            run.status = Status::Started;
            run.accept(outcome)
        } else {
            run.hand_in(caller, now, outcome)
        }
    };
    finds(Rules { hand_in, ..KERNEL }, LOST_CLAIM);
}

#[test]
fn work_for_an_owner_without_access_is_found() {
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        issue.owner_access = OwnerAccess::Kept;
        next_step(&issue, world)
    };
    finds(
        Rules {
            next_step,
            ..KERNEL
        },
        NO_STRANGER,
    );
}

#[test]
fn an_issue_that_goes_back_without_an_answer_is_found() {
    // Core blames the builder itself.
    let next_step = |issue: &Issue, world: &World| {
        let step = next_step(issue, world);
        if matches!(step, Step::Ask(Question::WhoWasWrong(_))) {
            Step::Back {
                to: IssueState::Build,
                blame: Blame::Build,
            }
        } else {
            step
        }
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds(mistake, ASKS_FIRST);
    finds(mistake, SAYS_WHY);
}

#[test]
fn an_issue_that_goes_back_with_a_part_on_main_is_found() {
    // Required checks send it back at once, wherever the rest of it is.
    let next_step = |issue: &Issue, world: &World| {
        let has_failed = |run: &Run| run.attempt == Some(issue.attempt) && is_failed_landing(run);
        if issue.runs.iter().any(has_failed) {
            Step::Back {
                to: IssueState::Build,
                blame: Blame::Build,
            }
        } else {
            next_step(issue, world)
        }
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds_in(
        Orders {
            rules: mistake,
            parts: &["api", "web"],
            troubles: 1,
            ..POGGLE
        },
        LEAVES_MAIN,
    );
}

#[test]
fn a_part_that_is_forgotten_when_another_one_of_its_repo_comes_out_is_found() {
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        let has_passed = |run: &Run| matches!(run.status, Status::Ended(Outcome::Passed(_)));
        let is_revert =
            |run: &Run| landing(run).is_some_and(|landing| landing.purpose == Purpose::Revert);
        if issue
            .runs
            .iter()
            .any(|run| is_revert(run) && has_passed(run))
        {
            issue.runs.retain(|run| landing(run).is_none());
        }
        next_step(&issue, world)
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds_in(
        Orders {
            rules: mistake,
            parts: &["poggle", "poggle"],
            troubles: 1,
            ..POGGLE
        },
        LEAVES_MAIN,
    );
}

#[test]
fn a_part_that_lands_on_the_commit_of_another_issue_unchecked_is_found() {
    // Core thinks that only its own parts move main.
    let next_step = |issue: &Issue, world: &World| {
        let mut world = world.clone();
        let is_landed = |run: &&Run| {
            landing(run).is_some() && matches!(run.status, Status::Ended(Outcome::Passed(_)))
        };
        if let Some(built) = issue.built() {
            let landed = issue.runs.iter().filter(is_landed).count();
            world.main.commits = built.after(landed);
        }
        next_step(issue, &world)
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds_in(
        Orders {
            rules: mistake,
            parts: &["poggle", "poggle"],
            troubles: 1,
            ..POGGLE
        },
        CHECKED_EVERY_MAIN,
    );
}

#[test]
fn failed_required_checks_that_are_forgotten_are_found() {
    // Only the newest main counts, and the landing was for an older one.
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        issue.runs.retain(|run| {
            !is_failed_landing(run)
                || landing(run).is_some_and(|landing| {
                    world.main.commits.get(&landing.repo) == Some(&landing.base)
                })
        });
        next_step(&issue, world)
    };
    finds(
        Rules {
            next_step,
            ..KERNEL
        },
        STAYS_FAILED,
    );
}

#[test]
fn a_check_of_an_old_commit_is_found() {
    // Every check counts for the newest build.
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        if let Some(built) = issue.built() {
            for run in &mut issue.runs {
                if let Job::Check { change, .. } = &mut run.job {
                    change.clone_from(&built);
                    run.attempt = Some(issue.attempt);
                }
            }
        }
        next_step(&issue, world)
    };
    finds(
        Rules {
            next_step,
            ..KERNEL
        },
        CHECKED_COMMIT,
    );
}

#[test]
fn a_check_on_an_old_main_is_found() {
    // Every commit counts as made on the main of now.
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        for run in &mut issue.runs {
            if let Job::Build { base, .. }
            | Job::Check {
                change: Change { base, .. },
                ..
            } = &mut run.job
            {
                base.clone_from(&world.main.commits);
            }
        }
        next_step(&issue, world)
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds(mistake, CHECKED_MAIN);
    finds(mistake, CHECKED_EVERY_MAIN);
}

#[test]
fn a_merge_repeated_after_a_restart_is_found() {
    // Core does not ask the code host about a landing that it has not marked as started. After
    // a send it holds nothing in memory, so this is all that it knows after a restart too.
    let next_step = |issue: &Issue, world: &World| {
        let mut world = world.clone();
        for run in &issue.runs {
            if run.status == Status::Asked && landing(run).is_some() {
                world.seen.remove(&run.id);
            }
        }
        next_step(issue, &world)
    };
    finds(
        Rules {
            next_step,
            ..KERNEL
        },
        LANDS_ONCE,
    );
}

#[test]
fn work_before_the_answer_is_found() {
    let next_step = |issue: &Issue, world: &World| {
        let mut issue = issue.clone();
        issue.undecided = false;
        next_step(&issue, world)
    };
    finds(
        Rules {
            next_step,
            ..KERNEL
        },
        WAITS,
    );
}

#[test]
fn a_build_that_goes_on_with_a_new_base_is_found() {
    let next_step = |issue: &Issue, world: &World| {
        let mut step = next_step(issue, world);
        if let Step::Start(Job::Build { base, .. }) = &mut step {
            base.clone_from(&world.main.commits);
        }
        step
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds_in(
        Orders {
            rules: mistake,
            builder: Builder::Factory,
            ..POGGLE
        },
        GOES_ON,
    );
}

#[test]
fn a_build_that_starts_over_after_the_answer_is_found() {
    let next_step = |issue: &Issue, world: &World| {
        let mut step = next_step(issue, world);
        if let Step::Start(Job::Build { base, start }) = &mut step {
            base.clone_from(&world.main.commits);
            start.clone_from(base);
        }
        step
    };
    let mistake = Rules {
        next_step,
        ..KERNEL
    };
    finds_in(
        Orders {
            rules: mistake,
            builder: Builder::Factory,
            ..POGGLE
        },
        GOES_ON,
    );
}
