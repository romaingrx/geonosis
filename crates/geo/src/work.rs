use std::{
    env::{self, VarError},
    future::pending,
    io,
    path::PathBuf,
    time::SystemTime,
};

use api::runs::{
    ADDRESS, Agent, Assignment, GATEWAY, GATEWAY_TOKEN_FILE, HandIn, RunResult, TOKEN_FILE, Work,
};
use reqwest::StatusCode;
use thiserror::Error;
use tokio::{
    join, select,
    sync::watch,
    time::{Instant, timeout},
};

mod check;
mod conversation;
mod duty;
mod inbox;
mod live_code;
mod outbox;

pub(crate) use self::duty::schema;
use self::{
    check::{check, compare},
    conversation::Conversation,
    duty::Duty,
    inbox::CoreInbox,
    live_code::LiveCode,
};
use crate::{
    checkout::{Checkout, GitError, Unfinished},
    core::{Core, CoreError},
    harness::{
        Ending, Event, Gateway, Harness, HarnessError, Inbox, Model, OnEvent, Task, ToolServer,
    },
    product::ProductError,
    reason::reason,
    token::{TokenFile, without_tokens},
};

#[derive(Clone, Debug)]
pub struct Settings {
    pub address: String,
    pub token: TokenFile,
    pub gateway: Gateway,
    pub folder: PathBuf,
    /// `geo` itself, which the harness starts again for its tools.
    pub program: PathBuf,
}

#[derive(Debug, Error)]
pub enum SettingsError {
    #[error("cannot read the setting {name}")]
    Setting {
        name: &'static str,
        source: VarError,
    },
    #[error("cannot tell the current folder or program")]
    Place(#[from] io::Error),
}

#[derive(Debug, Error)]
pub enum WorkError {
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error(transparent)]
    Git(#[from] GitError),
    #[error(transparent)]
    Product(#[from] ProductError),
    #[error("cannot get the hidden checks")]
    Checks,
    #[error("cannot start a hidden check")]
    Bench(#[source] io::Error),
    #[error("main does not build: {0}")]
    Main(String),
    #[error("the pod of the product did not answer a check")]
    NoProduct,
    #[error("cannot compare the maps: {0}")]
    NoMap(String),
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
    #[error("geo did not get what this job needs, but {0} repos to start from")]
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
            program: env::current_exe()?,
        })
    }
}

pub(crate) fn setting(name: &'static str) -> Result<String, SettingsError> {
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
    let left = SystemTime::from(assignment.expires_at.0)
        .duration_since(SystemTime::now())
        .or(Err(WorkError::Late))?;
    let end = Instant::now().checked_add(left).ok_or(WorkError::Late)?;
    let worked = timeout(
        left,
        hand_in(settings, &core, harnesses, assignment, end, on_event),
    )
    .await
    .or(Err(WorkError::Late))?;
    match worked {
        Ok(handed_in) => Ok(deliver(&core, &handed_in).await?),
        Err(error) => Err(match tell(&core, &error).await {
            Ok(()) => error,
            Err(source) => WorkError::Untold {
                reason: reason(&error),
                source,
            },
        }),
    }
}

/// The next builder has to read why core did not take a build.
async fn deliver(core: &Core, handed_in: &HandIn) -> Result<(), CoreError> {
    match (core.hand_in(handed_in).await, &handed_in.result) {
        (
            Err(CoreError::Refused {
                status: StatusCode::BAD_REQUEST,
                message,
            }),
            RunResult::Built { .. },
        ) => {
            let summary = format!(
                "Core refused this build: {message}\n\n{}",
                handed_in.summary
            );
            core.hand_in(&HandIn {
                result: RunResult::Failed,
                summary,
                ..handed_in.clone()
            })
            .await
        }
        (delivered, _) => delivered,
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
    core: &Core,
    harnesses: &[&dyn Harness],
    assignment: Assignment,
    end: Instant,
    on_event: &mut OnEvent<'_>,
) -> Result<HandIn, WorkError> {
    match &assignment.work {
        Work::Prompt { agent, prompt } => {
            let harness = harnesses
                .iter()
                .find(|one| one.name() == agent.harness)
                .ok_or_else(|| WorkError::UnknownHarness(agent.harness.clone()))?;
            let inbox = CoreInbox::new(core);
            let happened = watch::Sender::new(());
            let mut on_event = |event: Event| {
                inbox.note(&event);
                happened.send_replace(());
                on_event(event);
            };
            let mut conversation = Conversation::new(core, *harness);
            let asked = select! {
                asked = ask_agent(
                    (settings, core),
                    *harness,
                    &assignment,
                    (agent, prompt),
                    &inbox,
                    end,
                    (&mut on_event, happened.subscribe()),
                ) => asked,
                never = conversation.follow(happened.subscribe()) => match never {},
            };
            let left = end.saturating_duration_since(Instant::now());
            join!(inbox.finish(left), conversation.finish(left));
            asked
        }
        Work::Check { address, names } => check(settings, &assignment, address, names, end).await,
        Work::Compare => compare(settings, &assignment).await,
    }
}

async fn ask_agent(
    (settings, core): (&Settings, &Core),
    harness: &dyn Harness,
    assignment: &Assignment,
    (agent, prompt): (&Agent, &str),
    inbox: &dyn Inbox,
    end: Instant,
    (on_event, events): (&mut OnEvent<'_>, watch::Receiver<()>),
) -> Result<HandIn, WorkError> {
    let Assignment {
        run,
        job,
        code,
        checks,
        change,
        work: _,
        expires_at: _,
    } = assignment;
    let duty = Duty::of(*job)?;
    let (start, to_read, beside) = match (duty, checks, change.as_slice(), code.as_slice()) {
        (Duty::WriteChecks, Some(checks), [], product) => (checks, &checks.commit, product),
        (Duty::Plan | Duty::Build, None, [], [start]) => (start, &start.commit, &[][..]),
        (Duty::Review, None, [change], [start]) if change.repo == start.repo => {
            (start, &change.commit, &[][..])
        }
        _ => return Err(WorkError::Repos(code.len())),
    };

    let fetch = |from, readable| {
        Checkout::create(
            &settings.folder,
            &settings.address,
            &settings.token,
            *run,
            from,
            readable,
        )
    };
    let checkout = fetch(start, to_read).await?;
    for repo in beside {
        fetch(repo, &repo.commit).await?;
    }
    let task = Task {
        prompt: prompt.to_owned(),
        folder: checkout.folder().to_owned(),
        schema: duty.schema().map_err(WorkError::Schema)?,
        model: Model {
            name: agent.model.clone(),
            effort: agent.effort.clone(),
            gateway: settings.gateway.clone(),
        },
        tools: duty.may_ask().then(|| {
            ToolServer::new(
                settings.program.clone(),
                settings.address.clone(),
                &settings.token,
            )
        }),
    };
    let mut live_code = match duty {
        Duty::Build => {
            let folder = settings.folder.join(".live-code");
            LiveCode::start(core, &start.repo, &checkout, &folder).await
        }
        Duty::Plan | Duty::WriteChecks | Duty::Review => None,
    };
    let following = async {
        match &mut live_code {
            Some(live_code) => live_code.follow(events).await,
            None => pending().await,
        }
    };
    let finished = select! {
        finished = harness.work(&task, inbox, on_event) => finished,
        never = following => match never {},
    };
    if let Some(live_code) = live_code {
        let left = end.saturating_duration_since(Instant::now());
        live_code.finish(left).await;
    }
    let finished = finished?;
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
