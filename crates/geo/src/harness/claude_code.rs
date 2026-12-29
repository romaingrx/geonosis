use std::{io, path::PathBuf, process::Stdio};

use api::runs::GATEWAY_TOKEN_FILE;
use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{Value, json};
use thiserror::Error;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncRead, AsyncWriteExt as _, BufReader},
    process::Command,
    try_join,
};

use super::{Ending, Finished, Harness, HarnessError, Instructions, ModelAccess, Task};

/// Those that need a network are missing, and the one for subagents.
const TOOLS: &str = "Bash,Edit,Read,Skill,Write";

/// The name that Claude Code gives to messages of its own.
const NO_MODEL: &str = "<synthetic>";

/// Runs the program without a person, see <https://code.claude.com/docs/en/headless>.
#[derive(Clone, Debug)]
pub struct ClaudeCode {
    program: PathBuf,
}

#[derive(Debug, Error)]
enum ClaudeError {
    #[error("cannot run it")]
    Run(#[from] io::Error),
    #[error("it wrote a line that is no JSON")]
    Unreadable(#[from] serde_json::Error),
    #[error("it ended without a result")]
    NoResult,
    #[error("its cost is no number of dollars")]
    Cost,
    #[error("{0}")]
    Broken(String),
}

/// The lines that it prints. There are more kinds, and more fields.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Event {
    Assistant {
        message: Message,
    },
    Result(Summary),
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
struct Message {
    model: String,
}

#[derive(Deserialize)]
struct Summary {
    is_error: bool,
    /// Missing when it stopped for a reason of its own.
    #[serde(default)]
    result: String,
    stop_reason: Option<String>,
    total_cost_usd: f64,
}

impl ClaudeCode {
    #[must_use]
    pub const fn new(program: PathBuf) -> Self {
        Self { program }
    }
}

#[async_trait]
impl Harness for ClaudeCode {
    fn name(&self) -> &'static str {
        "claude-code"
    }

    async fn work(&self, task: &Task) -> Result<Finished, HarnessError> {
        let ModelAccess::Gateway(gateway) = &task.model.access else {
            return Err(HarnessError::Unsupported("the sign-in of a person"));
        };
        if task.instructions != Instructions::OfTheRepo {
            return Err(HarnessError::Unsupported(
                "instructions that are not in the repo",
            ));
        }
        let mut command = Command::new(&self.program);
        command
            .args(["--print", "--output-format", "stream-json", "--verbose"])
            .args(["--model", &task.model.name, "--tools", TOOLS])
            // Nobody is there to ask. The pod is what holds the agent back.
            .args(["--permission-mode", "bypassPermissions"])
            .args([
                "--settings",
                &settings(&task.model.name, &gateway.url).to_string(),
            ])
            .current_dir(&task.folder)
            .env(GATEWAY_TOKEN_FILE, gateway.token.path());
        if let Some(effort) = &task.model.effort {
            command.args(["--effort", effort]);
        }
        run(command, &task.prompt)
            .await
            .map_err(|error| HarnessError::Failed(error.into()))
    }
}

/// They win over the settings of the repo, but only where they name the same thing. An honest
/// repo works with them. What holds a hostile one back is the network of the pod.
fn settings(model: &str, gateway: &str) -> Value {
    json!({
        // A shell runs it, again after each refusal of the gateway.
        "apiKeyHelper": format!("cat \"${GATEWAY_TOKEN_FILE}\""),
        // Otherwise a skill, an outage or a flagged message can bring in another model. The
        // repo can still add one here, which the gateway refuses.
        "availableModels": [model],
        "switchModelsOnFlag": false,
        "env": {
            "ANTHROPIC_BASE_URL": gateway,
            // Both would come before the token of the run.
            "ANTHROPIC_API_KEY": "",
            "ANTHROPIC_AUTH_TOKEN": "",
            // Other ways to a model.
            "CLAUDE_CODE_USE_ANTHROPIC_AWS": "",
            "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD": "",
            "CLAUDE_CODE_USE_BEDROCK": "",
            "CLAUDE_CODE_USE_FOUNDRY": "",
            "CLAUDE_CODE_USE_MANTLE": "",
            "CLAUDE_CODE_USE_VERTEX": "",
            "NO_PROXY": "*",
            "no_proxy": "*",
            "CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK": "1",
            // The model for small tasks.
            "ANTHROPIC_DEFAULT_HAIKU_MODEL": model,
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
            // Otherwise more can come after the last message.
            "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1",
            // The gateway refuses a tool that comes in later.
            "ENABLE_TOOL_SEARCH": "false",
        },
    })
}

async fn run(mut command: Command, prompt: &str) -> Result<Finished, ClaudeError> {
    let mut claude = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let (Some(mut input), Some(output)) = (claude.stdin.take(), claude.stdout.take()) else {
        return Err(ClaudeError::NoResult);
    };
    let ask = async {
        input.write_all(prompt.as_bytes()).await?;
        drop(input);
        Ok(())
    };
    let ((), finished) = try_join!(ask, listen(output))?;
    claude.wait().await?;
    Ok(finished)
}

async fn listen(output: impl AsyncRead + Unpin) -> Result<Finished, ClaudeError> {
    let mut lines = BufReader::new(output).lines();
    let mut model = None;
    let mut summary = None;
    while let Some(line) = lines.next_line().await? {
        match serde_json::from_str(&line)? {
            Event::Assistant { message } if message.model != NO_MODEL => {
                model = Some(message.model);
            }
            Event::Result(last) => summary = Some(last),
            Event::Assistant { .. } | Event::Other => {}
        }
    }
    let summary = summary.ok_or(ClaudeError::NoResult)?;
    let cost_micro_usd = micro_usd(summary.total_cost_usd)?;
    let ending = if summary.stop_reason.as_deref() == Some("refusal") {
        Ending::Refused
    } else if summary.is_error {
        return Err(ClaudeError::Broken(summary.result));
    } else {
        Ending::Answered(summary.result)
    };
    Ok(Finished {
        ending,
        model,
        cost_micro_usd,
    })
}

/// Through text, because Rust has no other checked way from a float to an integer.
fn micro_usd(usd: f64) -> Result<i64, ClaudeError> {
    format!("{:.0}", usd * 1e6)
        .parse()
        .or(Err(ClaudeError::Cost))
}
