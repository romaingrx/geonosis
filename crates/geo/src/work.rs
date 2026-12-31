use std::{
    env::{self, VarError},
    io,
    path::PathBuf,
    time::SystemTime,
};

use api::runs::{
    ADDRESS, Assignment, GATEWAY, GATEWAY_TOKEN_FILE, HandIn, RunResult, TOKEN_FILE, Work,
};
use thiserror::Error;
use tokio::time::timeout;

mod duty;

use self::duty::Duty;
use crate::{
    checkout::{Checkout, GitError, Unfinished},
    core::{Core, CoreError},
    harness::{Ending, Gateway, Harness, HarnessError, Model, OnEvent, Task},
    reason::reason,
    token::{TokenFile, without_tokens},
};

#[derive(Clone, Debug)]
pub struct Settings {
    pub address: String,
    pub token: TokenFile,
    pub gateway: Gateway,
    pub folder: PathBuf,
}

#[derive(Debug, Error)]
pub enum SettingsError {
    #[error("cannot read the setting {name}")]
    Setting {
        name: &'static str,
        source: VarError,
    },
    #[error("cannot tell the current folder")]
    Folder(#[from] io::Error),
}

#[derive(Debug, Error)]
pub enum WorkError {
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error(transparent)]
    Git(#[from] GitError),
    #[error(transparent)]
    Harness(#[from] HarnessError),
    #[error("the shape of the answer is no JSON")]
    Schema(#[source] serde_json::Error),
    #[error("the agent gave no answer in the wanted shape")]
    Answer(#[source] serde_json::Error),
    #[error(transparent)]
    Unfinished(#[from] Unfinished),
    #[error("geo cannot do this job until now")]
    OtherJob,
    #[error("geo cannot do this job with {0} repos")]
    Repos(usize),
    #[error("geo does not know the harness `{0}`")]
    UnknownHarness(String),
    #[error("the time of this run is over")]
    Late,
    #[error("{reason}\ncore did not get this reason")]
    Untold { reason: String, source: CoreError },
}

impl Settings {
    /// # Errors
    ///
    /// Returns an error when a setting is missing.
    pub fn of_pod() -> Result<Self, SettingsError> {
        Ok(Self {
            address: setting(ADDRESS)?,
            token: TokenFile::new(setting(TOKEN_FILE)?.into()),
            gateway: Gateway {
                url: setting(GATEWAY)?,
                token: TokenFile::new(setting(GATEWAY_TOKEN_FILE)?.into()),
            },
            folder: env::current_dir()?,
        })
    }
}

fn setting(name: &'static str) -> Result<String, SettingsError> {
    env::var(name).map_err(|source| SettingsError::Setting { name, source })
}

/// # Errors
///
/// Returns an error when the run could not be done. Core gets the reason if it can.
pub async fn work(
    settings: &Settings,
    harnesses: &[&dyn Harness],
    on_event: &mut OnEvent<'_>,
) -> Result<(), WorkError> {
    let core = Core::new(&settings.address, &settings.token)?;
    let assignment = core.assignment().await?;
    let left = SystemTime::from(assignment.expires_at)
        .duration_since(SystemTime::now())
        .or(Err(WorkError::Late))?;
    let worked = timeout(left, hand_in(settings, harnesses, assignment, on_event))
        .await
        .or(Err(WorkError::Late))?;
    match worked {
        Ok(handed_in) => Ok(core.hand_in(&handed_in).await?),
        Err(error) => Err(match tell(&core, &error).await {
            Ok(()) => error,
            Err(source) => WorkError::Untold {
                reason: reason(&error),
                source,
            },
        }),
    }
}

async fn tell(core: &Core, error: &WorkError) -> Result<(), CoreError> {
    core.hand_in(&HandIn {
        result: RunResult::BrokeOff,
        summary: without_tokens(&said(&reason(error))),
        model_answered: None,
        cost_micro_usd: None,
    })
    .await
}

async fn hand_in(
    settings: &Settings,
    harnesses: &[&dyn Harness],
    assignment: Assignment,
    on_event: &mut OnEvent<'_>,
) -> Result<HandIn, WorkError> {
    let Assignment {
        run,
        job,
        code,
        checks,
        change,
        work: assigned,
        expires_at: _,
    } = assignment;
    let duty = Duty::of(job)?;
    let Work::Prompt { agent, prompt } = assigned else {
        return Err(WorkError::OtherJob);
    };
    let (start, to_read, beside) = match (duty, &checks, change.as_slice(), code.as_slice()) {
        (Duty::WriteChecks, Some(checks), [], product) => (checks, &checks.commit, product),
        (Duty::Plan | Duty::Build, None, [], [start]) => (start, &start.commit, &[][..]),
        (Duty::Review, None, [change], [start]) if change.repo == start.repo => {
            (start, &change.commit, &[][..])
        }
        _ => return Err(WorkError::Repos(code.len())),
    };
    let Some(harness) = harnesses.iter().find(|one| one.name() == agent.harness) else {
        return Err(WorkError::UnknownHarness(agent.harness));
    };

    let fetch = |from, readable| {
        Checkout::create(
            &settings.folder,
            &settings.address,
            &settings.token,
            run,
            from,
            readable,
        )
    };
    let checkout = fetch(start, to_read).await?;
    for repo in beside {
        fetch(repo, &repo.commit).await?;
    }
    let finished = harness
        .work(
            &Task {
                prompt,
                folder: checkout.folder().to_owned(),
                schema: duty.schema().map_err(WorkError::Schema)?,
                model: Model {
                    name: agent.model,
                    effort: agent.effort,
                    gateway: settings.gateway.clone(),
                },
            },
            on_event,
        )
        .await?;
    let (result, summary) = match &finished.ending {
        Ending::Refused => (RunResult::Refused, "The model refused the task.".to_owned()),
        Ending::Answered(answer) => duty.finish(&checkout, &start.repo, answer).await?,
    };
    Ok(HandIn {
        result,
        summary: said(&summary),
        model_answered: finished.model,
        cost_micro_usd: finished.cost_micro_usd,
    })
}

/// Core takes no empty summary and no U+0000, and the work must not be lost for that.
fn said(answer: &str) -> String {
    let answer = answer.replace('\0', "");
    if answer.is_empty() {
        "The agent ended without a message.".to_owned()
    } else {
        answer
    }
}
