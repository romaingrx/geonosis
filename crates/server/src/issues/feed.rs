//! What happened to an issue, its runs and the questions about it, with the words that the
//! history only names.

use std::{collections::BTreeMap, iter};

use api::{
    feed::{IssueChange, IssueEvent},
    issues::IssuePlan,
    runs::Job,
    times::Timestamp,
};
use kernel::ids::{CommentId, DecisionId, RunId};
use uuid::Uuid;

use super::{IssueFact, Issues, service::IssueError, store};
use crate::{
    comments::{self, Comment, CommentFact},
    decisions::{self, DecisionFact, Words},
    history::{self, Message, Past, Subject as _},
    keys::Key as _,
    numbers::IssueNumber,
    pages::Slice,
    people,
    runs::{self, RunFact},
    wire::run_job,
};

/// An event with its place in the history.
pub(super) struct Happened {
    pub(super) seq: i64,
    event: IssueEvent,
}

#[derive(Clone, Copy)]
pub(super) enum About {
    Issue,
    Run(RunId, Job),
    Decision(DecisionId),
    Comment(CommentId),
}

pub(super) enum Fact {
    Issue(IssueFact),
    Run(RunId, Job, RunFact),
    Decision(DecisionId, DecisionFact),
    Comment(CommentId, CommentFact),
}

/// What the facts about an issue name.
struct Named {
    plans: BTreeMap<Uuid, IssuePlan>,
    decisions: BTreeMap<DecisionId, Words>,
    comments: BTreeMap<CommentId, Comment>,
    drop_reason: Option<String>,
    people: BTreeMap<Uuid, String>,
}

impl Issues {
    /// From new to old.
    pub(super) async fn history(
        &self,
        number: IssueNumber,
        slice: &Slice<i64>,
    ) -> Result<Vec<Happened>, IssueError> {
        let reader = self.0.reader()?;
        // A run that is asked for between two reads would be missing on every page.
        let mut db = self.0.snapshot().await?;
        let issue = store::find(&mut *db, reader, number)
            .await?
            .ok_or(IssueError::NotFound(number))?;
        let runs = runs::of_issue(&mut *db, issue.id).await?;
        let decisions = decisions::of_issue(&mut *db, issue.id, issue.state).await?;
        let comments = comments::of_issue(&mut db, issue.id).await?;
        let subjects = subjects(
            issue.number,
            runs.iter().map(|run| (run.id, run_job(&run.job))),
            decisions.keys().copied(),
            comments.keys().copied(),
        );
        let wanted: Vec<_> = subjects.keys().cloned().collect();
        let page = history::page(&mut *db, &wanted, slice.after, Some(slice.rows()))
            .await?
            .into_iter()
            .map(|past| {
                let about = subjects.get(&past.subject).copied();
                let fact = about.ok_or_else(missing)?.fact(&past)?;
                Ok((past, fact))
            })
            .collect::<sqlx::Result<Vec<_>>>()?;
        let people: Vec<_> = page.iter().flat_map(|(_, fact)| fact.people()).collect();
        let named = Named {
            plans: runs::plans_of_issue(&mut *db, issue.id).await?,
            decisions,
            comments,
            drop_reason: store::drop_reason(&mut *db, issue.id).await?,
            people: people::names(&mut *db, &people).await?,
        };
        page.into_iter()
            .map(|(past, fact)| {
                Ok(Happened {
                    seq: past.seq,
                    event: IssueEvent {
                        change: named.change(&fact)?,
                        id: past.id,
                        at: Timestamp(past.at),
                        by: past.by,
                    },
                })
            })
            .collect()
    }
}

/// By the names that the history gives them.
pub(super) fn subjects(
    issue: IssueNumber,
    runs: impl Iterator<Item = (RunId, Job)>,
    decisions: impl Iterator<Item = DecisionId>,
    comments: impl Iterator<Item = CommentId>,
) -> BTreeMap<String, About> {
    let runs = runs.map(|(run, job)| (run.name(), About::Run(run, job)));
    let decisions = decisions.map(|decision| (decision.name(), About::Decision(decision)));
    let comments = comments.map(|comment| (comment.name(), About::Comment(comment)));
    iter::once((issue.name(), About::Issue))
        .chain(runs)
        .chain(decisions)
        .chain(comments)
        .collect()
}

impl About {
    pub(super) fn fact(self, past: &Past) -> sqlx::Result<Fact> {
        Ok(match self {
            Self::Issue => Fact::Issue(past.fact::<IssueNumber>()?),
            Self::Run(run, job) => Fact::Run(run, job, past.fact::<RunId>()?),
            Self::Decision(decision) => Fact::Decision(decision, past.fact::<DecisionId>()?),
            Self::Comment(comment) => Fact::Comment(comment, past.fact::<CommentId>()?),
        })
    }
}

impl Fact {
    pub(super) fn told(&self) -> Option<Message> {
        match self {
            Self::Issue(fact) => IssueNumber::told(fact),
            Self::Run(_, _, fact) => RunId::told(fact),
            Self::Decision(_, fact) => DecisionId::told(fact),
            Self::Comment(_, fact) => CommentId::told(fact),
        }
    }

    fn people(&self) -> Vec<Uuid> {
        match self {
            Self::Issue(fact) => fact.people(),
            Self::Run(..) | Self::Comment(..) => Vec::new(),
            Self::Decision(_, fact) => fact.people(),
        }
    }
}

impl Named {
    fn change(&self, fact: &Fact) -> sqlx::Result<IssueChange> {
        match fact {
            Fact::Issue(fact) => self.of_issue(fact),
            Fact::Run(run, job, fact) => Ok(of_run(*run, *job, fact)),
            Fact::Decision(decision, fact) => self.of_decision(*decision, fact),
            Fact::Comment(comment, fact) => self.of_comment(*comment, fact),
        }
    }

    fn of_issue(&self, fact: &IssueFact) -> sqlx::Result<IssueChange> {
        Ok(match fact {
            IssueFact::Created { .. } => IssueChange::Created,
            IssueFact::Advanced { state } => IssueChange::Advanced {
                from: state.from,
                to: state.to,
            },
            IssueFact::WentBack { state, failed } => IssueChange::WentBack {
                from: state.from,
                to: state.to,
                failed: *failed,
            },
            IssueFact::SetBack { because } => IssueChange::SetBack {
                because: because.clone(),
            },
            IssueFact::Reassigned { owner } => IssueChange::Reassigned {
                from: self.person(owner.from)?,
                to: self.person(owner.to)?,
            },
            IssueFact::SetupMoved { version } => IssueChange::SetupMoved {
                from: version.from,
                to: version.to,
            },
            IssueFact::Dropped { state } => IssueChange::Dropped {
                from: state.from,
                reason: self.drop_reason.clone().ok_or_else(missing)?,
            },
            IssueFact::Planned { plan } => IssueChange::Planned {
                from: plan.from.map(|run| self.plan(run)).transpose()?,
                to: self.plan(plan.to)?,
            },
        })
    }

    fn person(&self, id: Uuid) -> sqlx::Result<String> {
        self.people.get(&id).cloned().ok_or_else(missing)
    }

    fn plan(&self, run: Uuid) -> sqlx::Result<IssuePlan> {
        self.plans.get(&run).cloned().ok_or_else(missing)
    }

    fn of_decision(&self, id: DecisionId, fact: &DecisionFact) -> sqlx::Result<IssueChange> {
        let words = self.decisions.get(&id).ok_or_else(missing)?;
        let (decision, question) = (id.uuid(), words.question.clone());
        Ok(match fact {
            DecisionFact::Asked { subject, person } => IssueChange::Asked {
                decision,
                topic: *subject,
                question,
                person: self.person(*person)?,
            },
            DecisionFact::Reassigned { asked } => IssueChange::QuestionReassigned {
                decision,
                question,
                from: self.person(asked.from)?,
                to: self.person(asked.to)?,
            },
            DecisionFact::Answered { subject } => {
                let (option, reason) = words.answer.clone().ok_or_else(missing)?;
                IssueChange::Answered {
                    decision,
                    topic: *subject,
                    question,
                    option: option.as_str().to_owned(),
                    reason,
                }
            }
        })
    }

    fn of_comment(&self, id: CommentId, fact: &CommentFact) -> sqlx::Result<IssueChange> {
        let found = self.comments.get(&id).ok_or_else(missing)?;
        let comment = found.into();
        Ok(match fact {
            CommentFact::Written => IssueChange::Commented { comment },
            CommentFact::Replied { reply } => {
                let reply = found.replies.iter().find(|one| one.id == *reply);
                let reply = reply.cloned().ok_or_else(missing)?.into();
                IssueChange::CommentReplied { comment, reply }
            }
            CommentFact::Resolved => IssueChange::CommentResolved { comment },
            CommentFact::Reopened => IssueChange::CommentReopened { comment },
        })
    }
}

fn of_run(id: RunId, job: Job, fact: &RunFact) -> IssueChange {
    let run = id.uuid();
    match fact {
        RunFact::Asked { .. } => IssueChange::RunAsked { run, job },
        RunFact::Started => IssueChange::RunStarted { run, job },
        RunFact::Ended { outcome, cause } => IssueChange::RunEnded {
            run,
            job,
            outcome: *outcome,
            cause: *cause,
        },
        RunFact::Renewed { expires_at } => IssueChange::RunRenewed {
            run,
            job,
            from: expires_at.from,
            to: expires_at.to,
        },
    }
}

pub(super) fn missing() -> sqlx::Error {
    sqlx::Error::Decode("the history names something that is not there".into())
}

impl From<Happened> for IssueEvent {
    fn from(happened: Happened) -> Self {
        happened.event
    }
}
