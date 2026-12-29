mod output;
mod settings;

use std::path::PathBuf;

use tokio::process::Command;

use self::{output::Line, settings::Settings};
use super::{Finished, HarnessError, Instructions, ModelAccess, Program, Task};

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
}

impl Program for ClaudeCode {
    const NAME: &'static str = "claude-code";

    type Line = Line;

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

    fn finished(lines: Vec<Line>) -> Result<Finished, HarnessError> {
        output::finished(lines)
    }
}
