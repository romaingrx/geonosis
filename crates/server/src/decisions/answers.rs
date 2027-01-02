use std::collections::{BTreeMap, BTreeSet};

use kernel::{
    approvals::{Answer, Answered, Version},
    ids::RunId,
    issues::Fault,
};

use super::{
    Choice,
    details::named,
    questions,
    store::{AnswerRow, SubjectColumn},
};

/// What people said about an issue and its goal, from old to new.
#[derive(Default)]
pub(crate) struct Answers {
    pub(crate) goal: Vec<Answered>,
    pub(crate) map: Vec<Answered>,
    pub(crate) merge: Vec<Answered>,
    /// A question about the issue is open.
    pub(crate) undecided: bool,
    pub(crate) retried: BTreeSet<RunId>,
    pub(crate) faults: BTreeMap<RunId, Fault>,
}

impl Answers {
    pub(super) fn new(rows: Vec<AnswerRow>) -> sqlx::Result<Self> {
        let mut answers = Self::default();
        for row in rows {
            let said = row.answer.map(Choice::from);
            let approvals = match row.subject {
                SubjectColumn::Goal => &mut answers.goal,
                SubjectColumn::MapChange => &mut answers.map,
                SubjectColumn::Merge => &mut answers.merge,
                SubjectColumn::Question | SubjectColumn::Access => {
                    let helps = row.subject == SubjectColumn::Question;
                    match (said, row.run) {
                        (None, _) => answers.undecided = true,
                        (Some(answer), Some(run)) if helps || answer == Choice::yes() => {
                            answers.retried.insert(run.into());
                        }
                        (Some(_), _) => {}
                    }
                    continue;
                }
                SubjectColumn::FailedCheck => {
                    let Some(answer) = said else {
                        answers.undecided = true;
                        continue;
                    };
                    let run = named(row.run)?;
                    answers
                        .faults
                        .insert(run.into(), questions::fault(&answer)?);
                    continue;
                }
                SubjectColumn::Pause | SubjectColumn::Trust => continue,
            };
            let answer = match said {
                Some(answer) if answer == Choice::yes() => Answer::Yes,
                Some(_) => Answer::No,
                None => continue,
            };
            // Postgres saves no approval without the person who was asked.
            if let Some(owner) = row.asked {
                approvals.push(Answered {
                    owner: owner.into(),
                    version: Version::new(row.version),
                    answer,
                });
            }
        }
        Ok(answers)
    }
}
