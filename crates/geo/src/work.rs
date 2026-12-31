use std::{
    env::{self, VarError},
    io,
    path::PathBuf,
    time::SystemTime,
};

use api::{
    commits::RepoCommit,
    runs::{
        ADDRESS, Assignment, GATEWAY, GATEWAY_TOKEN_FILE, HandIn, Job, RunResult, TOKEN_FILE, Work,
    },
};
use thiserror::Error;
use tokio::time::timeout;

use crate::{
    checkout::{Checkout, GitError},
    core::{Core, CoreError},
    harness::{Ending, Finished, Gateway, Harness, HarnessError, Model, OnEvent, Task},
    token::TokenFile,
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
    #[error("geo can only do a build until now")]
    OtherJob,
    #[error("geo can only work on one repo until now, and this run has {0}")]
    Repos(usize),
    #[error("geo does not know the harness `{0}`")]
    UnknownHarness(String),
    #[error("the time of this run is over")]
    Late,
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
/// Returns an error when the run could not be done. Then nothing is handed in, and core sees
/// a pod that ended without a result, which says nothing about the change.
pub async fn work(
    settings: &Settings,
    harnesses: &[&dyn Harness],
    on_event: &mut OnEvent<'_>,
) -> Result<(), WorkError> {
    let core = Core::new(&settings.address, &settings.token)?;
    let assignment = core.assignment().await?;
    let left = SystemTime::from(assignment.expires_at.0)
        .duration_since(SystemTime::now())
        .or(Err(WorkError::Late))?;
    timeout(left, async {
        let handed_in = build(settings, harnesses, assignment, on_event).await?;
        Ok(core.hand_in(&handed_in).await?)
    })
    .await
    .or(Err(WorkError::Late))?
}

async fn build(
    settings: &Settings,
    harnesses: &[&dyn Harness],
    assignment: Assignment,
    on_event: &mut OnEvent<'_>,
) -> Result<HandIn, WorkError> {
    let (Job::Build, Work::Prompt { agent, prompt }) = (assignment.job, assignment.work) else {
        return Err(WorkError::OtherJob);
    };
    let [start] = assignment.code.as_slice() else {
        return Err(WorkError::Repos(assignment.code.len()));
    };
    let Some(harness) = harnesses.iter().find(|one| one.name() == agent.harness) else {
        return Err(WorkError::UnknownHarness(agent.harness));
    };

    let checkout = Checkout::create(
        &settings.folder,
        &settings.address,
        &settings.token,
        assignment.run,
        start,
    )
    .await?;
    let finished = harness
        .work(
            &Task {
                prompt,
                folder: checkout.folder().to_owned(),
                model: Model {
                    name: agent.model,
                    effort: agent.effort,
                    gateway: settings.gateway.clone(),
                },
            },
            on_event,
        )
        .await?;
    let (result, summary) = match finished.ending {
        Ending::Refused => (RunResult::Refused, "The model refused the task.".to_owned()),
        Ending::Answered(ref answer) => match checkout.finished().await? {
            Ok(commit) => {
                checkout.push(&commit).await?;
                let built = RepoCommit {
                    repo: start.repo.clone(),
                    commit,
                };
                (RunResult::Built { code: vec![built] }, said(answer))
            }
            Err(unfinished) => (
                RunResult::Failed,
                format!("{unfinished}\n\n{}", said(answer)),
            ),
        },
    };
    Ok(hand_in(result, summary, finished))
}

fn hand_in(result: RunResult, summary: String, finished: Finished) -> HandIn {
    HandIn {
        result,
        summary,
        model_answered: finished.model,
        cost_micro_usd: finished.cost_micro_usd,
    }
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
