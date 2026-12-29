//! What the kernel knows about a run, as the columns of its table hold it.

use std::collections::BTreeMap;

use api::changes::Covered;
use kernel::{
    approvals::Version,
    commits::CommitHash,
    ids::{PersonId, RunId},
    repos::{Change, Commits, Repo},
    runs::{Cause, Intent, Job, Landing, Outcome, Output, Place, Purpose, Run, Status},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Value};
use sqlx::error::BoxDynError;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    columns::{CommitColumn, RepoColumn, json},
    keys::{Key as _, KeyColumn},
    moments::moment,
    wire,
};

type Read<T> = Result<T, BoxDynError>;

/// Declares an enum of Postgres that has the same variants as one of the kernel.
macro_rules! column {
    ($column:ident, $name:literal, $type:ident: $($variant:ident),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, sqlx::Type)]
        #[sqlx(type_name = $name, rename_all = "snake_case")]
        #[serde(rename_all = "snake_case")]
        pub(super) enum $column {
            $($variant),+
        }

        impl From<&$type> for $column {
            fn from(value: &$type) -> Self {
                match value {
                    $($type::$variant { .. } => Self::$variant),+
                }
            }
        }
    };
}

column!(JobColumn, "job", Job: Plan, WriteChecks, TryChecks, TryAccess, Build, Check, Judge,
    Review, Combine, Land, LiveCheck);
column!(PurposeColumn, "purpose", Purpose: Change, Revert, Publish);
column!(PlaceColumn, "place", Place: Pod, Local, Core);
column!(StatusColumn, "run_status", Status: Asked, Started, Ended);
column!(OutcomeColumn, "outcome", Outcome: Passed, Failed, WrongCheck, NeedsAnswer, Broken,
    Stopped);
column!(CauseColumn, "cause", Cause: Lost, TimedOut, Refused, Unusable);

/// The columns that say what a run does.
pub(super) struct JobColumns<'a> {
    pub(super) job: JobColumn,
    pub(super) input: Value,
    pub(super) purpose: Option<PurposeColumn>,
    pub(super) landing: Option<&'a Landing>,
    pub(super) proof: Option<RunId>,
}

/// The columns that say how a run ended.
pub(super) struct EndColumns<'a> {
    pub(super) outcome: OutcomeColumn,
    pub(super) cause: Option<CauseColumn>,
    pub(super) output: Option<Value>,
    pub(super) landed: Option<&'a CommitHash>,
}

/// Everything that the kernel needs to know about a saved run.
pub(super) struct Row {
    pub(super) id: KeyColumn,
    pub(super) attempt: Option<i32>,
    pub(super) job: JobColumn,
    pub(super) input: Value,
    pub(super) place: PlaceColumn,
    pub(super) person_id: KeyColumn,
    pub(super) status: StatusColumn,
    pub(super) outcome: Option<OutcomeColumn>,
    pub(super) cause: Option<CauseColumn>,
    pub(super) output: Option<Value>,
    pub(super) purpose: Option<PurposeColumn>,
    pub(super) repo: Option<RepoColumn>,
    pub(super) base_commit: Option<CommitColumn>,
    pub(super) head_commit: Option<CommitColumn>,
    pub(super) landed_commit: Option<CommitColumn>,
    pub(super) proof_id: Option<KeyColumn>,
    pub(super) expires_at: OffsetDateTime,
}

type Hashes = BTreeMap<String, String>;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Wanted {
    covers: Vec<Covered>,
    interface: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Tried {
    checks: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Based {
    base: Hashes,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Building {
    base: Hashes,
    start: Hashes,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Reviewed {
    base: Hashes,
    head: Hashes,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Checked {
    base: Hashes,
    head: Hashes,
    checks: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Judged {
    check: Uuid,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Written {
    commit: String,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Built {
    head: Hashes,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Found {
    map: Option<String>,
}

impl<'a> JobColumns<'a> {
    pub(super) fn new(job: &'a Job) -> sqlx::Result<Self> {
        let input = match job {
            Job::Plan | Job::TryAccess | Job::Land(_) | Job::LiveCheck => {
                Ok(Value::Object(Map::new()))
            }
            Job::WriteChecks { covers, interface } => json(Wanted {
                covers: wire::covers(covers),
                interface: interface.as_ref().map(text),
            }),
            Job::TryChecks { checks } => json(Tried {
                checks: checks.as_str().to_owned(),
            }),
            Job::Build { base, start } => json(Building {
                base: hashes(base),
                start: hashes(start),
            }),
            Job::Combine { base, .. } => json(Based { base: hashes(base) }),
            Job::Check { change, checks } => json(Checked {
                base: hashes(&change.base),
                head: hashes(&change.head),
                checks: checks.as_str().to_owned(),
            }),
            Job::Judge { check } => json(Judged {
                check: check.uuid(),
            }),
            Job::Review { change } => json(Reviewed {
                base: hashes(&change.base),
                head: hashes(&change.head),
            }),
        }?;
        let (purpose, proof) = match job {
            Job::Combine { intent, .. } => {
                let because = if let Intent::Revert { because } = intent {
                    Some(*because)
                } else {
                    None
                };
                (Some(intent.purpose()), because)
            }
            Job::Land(landing) => (Some(landing.purpose), Some(landing.proof)),
            Job::Plan
            | Job::WriteChecks { .. }
            | Job::TryChecks { .. }
            | Job::TryAccess
            | Job::Build { .. }
            | Job::Check { .. }
            | Job::Judge { .. }
            | Job::Review { .. }
            | Job::LiveCheck => (None, None),
        };
        let landing = if let Job::Land(landing) = job {
            Some(landing)
        } else {
            None
        };
        Ok(Self {
            job: job.into(),
            input,
            purpose: purpose.as_ref().map(PurposeColumn::from),
            landing,
            proof,
        })
    }
}

impl CauseColumn {
    pub(super) fn of(outcome: &Outcome) -> Option<Self> {
        if let Outcome::Broken(cause) = outcome {
            Some(cause.into())
        } else {
            None
        }
    }
}

impl<'a> EndColumns<'a> {
    pub(super) fn new(outcome: &'a Outcome) -> sqlx::Result<Self> {
        let mut end = Self {
            outcome: outcome.into(),
            cause: CauseColumn::of(outcome),
            output: None,
            landed: None,
        };
        match outcome {
            Outcome::Passed(Output::Landed(commit)) => end.landed = Some(commit),
            Outcome::Passed(Output::Checks(commit)) => {
                end.output = Some(json(Written {
                    commit: commit.as_str().to_owned(),
                })?);
            }
            Outcome::Passed(Output::Built(head)) | Outcome::NeedsAnswer(head) => {
                end.output = Some(json(Built { head: hashes(head) })?);
            }
            Outcome::Passed(Output::Map(map)) => {
                end.output = Some(json(Found {
                    map: map.as_ref().map(text),
                })?);
            }
            Outcome::Passed(Output::Nothing)
            | Outcome::Failed
            | Outcome::WrongCheck
            | Outcome::Broken(_)
            | Outcome::Stopped => {}
        }
        Ok(end)
    }
}

impl TryFrom<Row> for Run {
    type Error = sqlx::Error;

    fn try_from(row: Row) -> sqlx::Result<Self> {
        row.run().map_err(sqlx::Error::Decode)
    }
}

impl Row {
    fn run(self) -> Read<Run> {
        Ok(Run {
            attempt: self.attempt.map(u32::try_from).transpose()?,
            job: self.job()?,
            place: match self.place {
                PlaceColumn::Pod => Place::Pod,
                PlaceColumn::Core => Place::Core,
                PlaceColumn::Local => Place::Local(PersonId::from(self.person_id)),
            },
            status: match self.status {
                StatusColumn::Asked => Status::Asked,
                StatusColumn::Started => Status::Started,
                StatusColumn::Ended => Status::Ended(outcome(
                    self.job,
                    self.outcome,
                    self.cause,
                    self.output,
                    self.landed_commit,
                )?),
            },
            expires_at: moment(self.expires_at)?,
            id: self.id.into(),
        })
    }

    fn job(&self) -> Read<Job> {
        Ok(match self.job {
            JobColumn::Plan => Job::Plan,
            JobColumn::WriteChecks => {
                let wanted: Wanted = read(&self.input)?;
                Job::WriteChecks {
                    covers: wire::covered(&wanted.covers),
                    interface: wanted.interface.map(Version::new),
                }
            }
            JobColumn::TryChecks => Job::TryChecks {
                checks: CommitHash::parse(&read::<Tried>(&self.input)?.checks)?,
            },
            JobColumn::TryAccess => Job::TryAccess,
            JobColumn::Build => {
                let building: Building = read(&self.input)?;
                Job::Build {
                    base: commits(&building.base)?,
                    start: commits(&building.start)?,
                }
            }
            JobColumn::Check => {
                let checked: Checked = read(&self.input)?;
                Job::Check {
                    change: change(&checked.base, &checked.head)?,
                    checks: CommitHash::parse(&checked.checks)?,
                }
            }
            JobColumn::Judge => Job::Judge {
                check: RunId::from_uuid(read::<Judged>(&self.input)?.check),
            },
            JobColumn::Review => {
                let reviewed: Reviewed = read(&self.input)?;
                Job::Review {
                    change: change(&reviewed.base, &reviewed.head)?,
                }
            }
            JobColumn::Combine => Job::Combine {
                intent: match self.purpose()? {
                    Purpose::Change => Intent::Change,
                    Purpose::Publish => Intent::Publish,
                    Purpose::Revert => Intent::Revert {
                        because: present(self.proof_id)?.into(),
                    },
                },
                base: commits(&read::<Based>(&self.input)?.base)?,
            },
            JobColumn::Land => Job::Land(Landing {
                purpose: self.purpose()?,
                repo: present(self.repo.clone())?.into(),
                base: present(self.base_commit.clone())?.into(),
                head: present(self.head_commit.clone())?.into(),
                proof: present(self.proof_id)?.into(),
            }),
            JobColumn::LiveCheck => Job::LiveCheck,
        })
    }

    fn purpose(&self) -> Read<Purpose> {
        Ok(match present(self.purpose)? {
            PurposeColumn::Change => Purpose::Change,
            PurposeColumn::Revert => Purpose::Revert,
            PurposeColumn::Publish => Purpose::Publish,
        })
    }
}

fn outcome(
    job: JobColumn,
    outcome: Option<OutcomeColumn>,
    cause: Option<CauseColumn>,
    output: Option<Value>,
    landed: Option<CommitColumn>,
) -> Read<Outcome> {
    Ok(match present(outcome)? {
        OutcomeColumn::Failed => Outcome::Failed,
        OutcomeColumn::WrongCheck => Outcome::WrongCheck,
        OutcomeColumn::NeedsAnswer => {
            Outcome::NeedsAnswer(commits(&read::<Built>(&present(output)?)?.head)?)
        }
        OutcomeColumn::Stopped => Outcome::Stopped,
        OutcomeColumn::Broken => Outcome::Broken(match present(cause)? {
            CauseColumn::Lost => Cause::Lost,
            CauseColumn::TimedOut => Cause::TimedOut,
            CauseColumn::Refused => Cause::Refused,
            CauseColumn::Unusable => Cause::Unusable,
        }),
        OutcomeColumn::Passed => Outcome::Passed(match job {
            JobColumn::Plan
            | JobColumn::TryChecks
            | JobColumn::TryAccess
            | JobColumn::Judge
            | JobColumn::Review
            | JobColumn::LiveCheck => Output::Nothing,
            JobColumn::WriteChecks => Output::Checks(CommitHash::parse(
                &read::<Written>(&present(output)?)?.commit,
            )?),
            JobColumn::Build | JobColumn::Combine => {
                Output::Built(commits(&read::<Built>(&present(output)?)?.head)?)
            }
            JobColumn::Check => {
                Output::Map(read::<Found>(&present(output)?)?.map.map(Version::new))
            }
            JobColumn::Land => Output::Landed(present(landed)?.into()),
        }),
    })
}

fn read<T: DeserializeOwned>(value: &Value) -> Read<T> {
    Ok(T::deserialize(value)?)
}

/// Postgres lets this column be empty only for another kind of run.
fn present<T>(column: Option<T>) -> Read<T> {
    column.ok_or_else(|| "a run misses a column that its kind needs".into())
}

fn text(version: &Version) -> String {
    version.as_str().to_owned()
}

fn hashes(commits: &Commits) -> Hashes {
    commits
        .iter()
        .map(|(repo, commit)| (repo.as_str().to_owned(), commit.as_str().to_owned()))
        .collect()
}

fn commits(hashes: &Hashes) -> Read<Commits> {
    hashes
        .iter()
        .map(|(repo, commit)| Ok((Repo::parse(repo)?, CommitHash::parse(commit)?)))
        .collect()
}

fn change(base: &Hashes, head: &Hashes) -> Read<Change> {
    Ok(Change {
        base: commits(base)?,
        head: commits(head)?,
    })
}
