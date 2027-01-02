mod output;
mod session;
mod settings;

use std::{io, path::PathBuf};

use async_trait::async_trait;
use serde_json::json;
use tokio::process::Command;

use self::{output::Output, session::session, settings::Settings};
use super::{Finished, Harness, HarnessError, Inbox, OnEvent, Session, Task, program::run};

/// Those that need a network are missing, and the one for subagents.
const TOOLS: &str = "Bash,Edit,Read,Skill,Write";

/// An agent sees it in the name of each tool.
const SERVER: &str = "geonosis";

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
        let settings = Settings::new(&task.model.name, &task.model.gateway.url);
        let mut command = Command::new(&self.program);
        command
            .args(["--print", "--verbose", "--replay-user-messages"])
            .args(["--input-format", "stream-json"])
            .args(["--output-format", "stream-json"])
            .args(["--model", &task.model.name, "--tools", TOOLS])
            // Nobody is there to ask. The pod is what holds the agent back.
            .args(["--permission-mode", "bypassPermissions"])
            .args(["--settings", &serde_json::to_string(&settings)?])
            .args(["--json-schema", &task.schema.to_string()]);
        if let Some(server) = &task.tools {
            let servers = json!({"mcpServers": {SERVER: {
                "type": "stdio",
                "command": server.program,
                "args": server.arguments,
                "env": server.environment,
            }}});
            command.args(["--mcp-config", &servers.to_string()]);
        }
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

    async fn work(
        &self,
        task: &Task,
        inbox: &dyn Inbox,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        let mut output = Output::default();
        run(self.command(task)?, task, &mut output, inbox, on_event).await?;
        output.finished()
    }

    async fn session(&self) -> io::Result<Session> {
        session().await
    }
}
