//! What an agent can do with Geonosis while it works, as tools of the Model Context Protocol. So
//! each harness gets the same ones, and only has to start the server.

use std::{collections::BTreeMap, path::PathBuf, sync::Arc};

use api::{
    decisions::NewQuestion,
    runs::{ADDRESS, TOKEN_FILE},
};
use rmcp::{
    ErrorData, ServerHandler, ServiceExt as _,
    model::{
        CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation,
        ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
    },
    service::{RequestContext, RoleServer, ServerInitializeError},
    transport::stdio,
};
use serde_json::{Map, Value, from_value};
use thiserror::Error;
use tokio::task::JoinError;

use crate::{
    core::{Core, CoreError},
    reason::reason,
    token::TokenFile,
    work::{SettingsError, schema, setting},
};

const ASK: &str = "ask";
const ABOUT_ASK: &str = "\
Ask the person who wants this change something that only a person can know. No answer comes while \
you work. Your job starts again once they answered.";
const SAVED: &str = "\
The question is saved, and no answer comes in this run. Do what does not depend on it, then end \
as usual.";

/// How a harness starts the server.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ToolServer {
    pub program: PathBuf,
    pub arguments: Vec<String>,
    pub environment: BTreeMap<String, String>,
}

impl ToolServer {
    pub(crate) fn new(program: PathBuf, address: String, token: &TokenFile) -> Self {
        let token = token.path().display().to_string();
        Self {
            program,
            arguments: vec!["serve-tools".to_owned()],
            environment: [(ADDRESS, address), (TOKEN_FILE, token)]
                .map(|(name, value)| (name.to_owned(), value))
                .into(),
        }
    }
}

#[derive(Debug, Error)]
pub enum ServeError {
    #[error(transparent)]
    Settings(#[from] SettingsError),
    #[error(transparent)]
    Core(#[from] CoreError),
    #[error("the tool `ask` has no schema")]
    Schema(#[from] serde_json::Error),
    #[error("the harness did not connect")]
    Connect(#[source] Box<ServerInitializeError>),
    #[error("the connection to the harness broke")]
    Broken(#[from] JoinError),
}

/// Serves the harness that started this program, until it hangs up.
///
/// # Errors
///
/// Returns an error when a setting is missing or the harness does not connect.
pub async fn serve() -> Result<(), ServeError> {
    let token = TokenFile::new(setting(TOKEN_FILE)?.into());
    let tools = Tools {
        core: Core::new(&setting(ADDRESS)?, &token)?,
        ask: Tool::new(
            ASK,
            ABOUT_ASK,
            Arc::new(from_value(schema::<NewQuestion>()?)?),
        ),
    };
    let running = tools
        .serve(stdio())
        .await
        .map_err(|error| ServeError::Connect(Box::new(error)))?;
    running.waiting().await?;
    Ok(())
}

struct Tools {
    core: Core,
    ask: Tool,
}

impl Tools {
    /// The inner error is for the agent, which then goes on.
    async fn ask(&self, arguments: Map<String, Value>) -> Result<(), String> {
        let question: NewQuestion =
            from_value(Value::Object(arguments)).map_err(|error| error.to_string())?;
        self.core
            .ask(&question)
            .await
            .map_err(|error| reason(&error))
    }
}

impl ServerHandler for Tools {
    fn get_info(&self) -> ServerConfig {
        let itself = Implementation::new("geonosis", env!("CARGO_PKG_VERSION"));
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(itself)
    }

    #[expect(
        clippy::unused_async_trait_impl,
        reason = "the list needs nothing from core"
    )]
    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        Ok(ListToolsResult::with_all_items(vec![self.ask.clone()]))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        if request.name != ASK {
            let message = format!("there is no tool `{}`", request.name);
            return Err(ErrorData::invalid_params(message, None));
        }
        let asked = self.ask(request.arguments.unwrap_or_default()).await;
        let result = match asked {
            Ok(()) => CallToolResult::success(vec![ContentBlock::text(SAVED)]),
            Err(why) => CallToolResult::error(vec![ContentBlock::text(format!(
                "The question is not saved: {why}"
            ))]),
        };
        Ok(result.into())
    }
}
