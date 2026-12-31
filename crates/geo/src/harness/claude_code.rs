mod output;
mod settings;

use std::path::PathBuf;

use async_trait::async_trait;
use tokio::process::Command;

use self::settings::Settings;
use super::{Finished, Harness, HarnessError, Instructions, ModelAccess, Task, program::run};

/// Those that need a network are missing, and the one for subagents.
const TOOLS: &str = "Bash,Edit,Read,Skill,Write";

/// Runs without a person, see <https://code.claude.com/docs/en/headless>.
#[derive(Clone, Debug)]
pub struct ClaudeCode {
    program: PathBuf,
}

impl ClaudeCode {
    #[must_use]
    pub const fn new(program: PathBuf) -> Self {
        Self { program }
    }

    fn command(&self, task: &Task) -> Result<Command, HarnessError> {
        let ModelAccess::Gateway(gateway) = &task.model.access else {
            return Err(HarnessError::Unsupported("the sign-in of a person"));
        };
        if task.instructions != Instructions::OfTheRepo {
            return Err(HarnessError::Unsupported(
                "instructions that are not in the repo",
            ));
        }
        let settings = Settings::new(&task.model.name, &gateway.url);
        let mut command = Command::new(&self.program);
        command
            .args(["--print", "--output-format", "stream-json", "--verbose"])
            .args(["--model", &task.model.name, "--tools", TOOLS])
            // Nobody is there to ask. The pod is what holds the agent back.
            .args(["--permission-mode", "bypassPermissions"])
            .args(["--settings", &serde_json::to_string(&settings)?]);
        if let Some(effort) = &task.model.effort {
            command.args(["--effort", effort]);
        }
        Ok(command)
    }
}

#[async_trait]
impl Harness for ClaudeCode {
    fn name(&self) -> &'static str {
        "claude-code"
    }

    async fn work(&self, task: &Task) -> Result<Finished, HarnessError> {
        output::finished(run(self.command(task)?, task).await?)
    }
}
