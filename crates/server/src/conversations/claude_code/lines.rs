//! The lines of Claude Code, as far as core understands them.

use api::{
    atif::{
        AtifAction, AtifCanonical, AtifCompaction, AtifContent, AtifFileWrite, AtifMedia,
        AtifMetrics, AtifModel, AtifReasoning, AtifSource, Object,
    },
    times::Timestamp,
};
use serde::Deserialize;
use serde_json::Value;

pub(super) enum Line {
    Assistant(AssistantLine),
    User(UserLine),
    System(SystemLine),
    Bookkeeping,
    Unknown,
}

#[derive(Clone, Deserialize)]
pub(super) struct Origin {
    pub(super) timestamp: Timestamp,
    /// Of Claude Code.
    pub(super) version: Option<String>,
    pub(super) cwd: Option<String>,
}

pub(super) struct AssistantLine {
    pub(super) uuid: String,
    pub(super) origin: Origin,
    pub(super) response_id: String,
    pub(super) model: Option<AtifModel>,
    pub(super) content: Vec<AtifContent>,
    pub(super) actions: Vec<AtifAction>,
    pub(super) stop_reason: Option<String>,
    pub(super) metrics: Option<AtifMetrics>,
}

pub(super) struct UserLine {
    pub(super) uuid: String,
    pub(super) origin: Origin,
    pub(super) results: Vec<ToolResult>,
    pub(super) words: Option<Words>,
    /// The agent that the tool started.
    pub(super) child: Option<String>,
}

pub(super) struct ToolResult {
    pub(super) action_id: String,
    pub(super) errored: bool,
    pub(super) output: Vec<AtifContent>,
}

pub(super) enum Words {
    Of(AtifSource, Vec<AtifContent>),
    /// What the agent reads instead of what came before.
    Summary(String),
}

pub(super) struct SystemLine {
    pub(super) uuid: String,
    pub(super) origin: Origin,
    pub(super) compaction: AtifCompaction,
}

/// Each one becomes records of its own, so a short line could become a lot of them.
const MOST_RESULTS: usize = 1000;

/// Several records repeat one, so a long one is no id.
#[derive(Deserialize)]
#[serde(try_from = "String")]
struct Id(String);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Written<M> {
    uuid: Id,
    #[serde(flatten)]
    origin: Origin,
    #[serde(default)]
    is_meta: bool,
    #[serde(default)]
    is_compact_summary: bool,
    /// The harness says in the place of the agent that the provider failed.
    #[serde(default)]
    is_api_error_message: bool,
    tool_use_result: Option<Value>,
    #[serde(flatten)]
    rest: M,
}

#[derive(Deserialize)]
struct Answer {
    message: Message,
}

#[derive(Deserialize)]
struct Message {
    id: Id,
    model: String,
    content: Vec<Value>,
    stop_reason: Option<String>,
    usage: Option<Usage>,
}

#[derive(Clone, Copy, Deserialize)]
#[expect(clippy::struct_field_names, reason = "the names of the provider")]
struct Usage {
    input_tokens: u64,
    output_tokens: u64,
    #[serde(default)]
    cache_read_input_tokens: u64,
    #[serde(default)]
    cache_creation_input_tokens: u64,
}

#[derive(Deserialize)]
struct Told {
    message: ToldMessage,
}

#[derive(Deserialize)]
struct ToldMessage {
    content: Content,
}

#[derive(Deserialize)]
struct Attached {
    attachment: Attachment,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Attachment {
    QueuedCommand {
        prompt: Content,
        source_uuid: Id,
    },
    #[serde(other)]
    Other,
}

#[derive(Default, Deserialize)]
#[serde(untagged)]
enum Content {
    Text(String),
    Blocks(Vec<Value>),
    #[default]
    Nothing,
}

#[derive(Deserialize)]
#[serde(tag = "subtype", rename_all = "snake_case")]
enum System {
    #[serde(rename_all = "camelCase")]
    CompactBoundary { compact_metadata: Shortened },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Shortened {
    trigger: String,
    pre_tokens: Option<u64>,
    post_tokens: Option<u64>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Block {
    Text {
        text: String,
    },
    Thinking {
        thinking: String,
        signature: Option<String>,
    },
    RedactedThinking {
        data: String,
    },
    ToolUse {
        id: Id,
        name: String,
        input: Object,
    },
    ToolResult {
        tool_use_id: Id,
        #[serde(default)]
        is_error: bool,
        #[serde(default)]
        content: Content,
    },
    Image {
        source: Media,
    },
    Document {
        source: Media,
    },
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Media {
    Base64 { media_type: String, data: String },
}

impl TryFrom<String> for Id {
    type Error = &'static str;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        if text.len() > 256 {
            Err("this is too long for an id")
        } else {
            Ok(Self(text))
        }
    }
}

impl Line {
    /// None when it is no part of the conversation.
    pub(super) const fn origin(&self) -> Option<&Origin> {
        match self {
            Self::Assistant(line) => Some(&line.origin),
            Self::User(line) => Some(&line.origin),
            Self::System(line) => Some(&line.origin),
            Self::Bookkeeping | Self::Unknown => None,
        }
    }

    pub(super) fn parse(raw: &Object) -> Self {
        let line = match raw.get("type").and_then(Value::as_str) {
            Some("assistant") => assistant(raw).map(Self::Assistant),
            Some("user") => user(raw).map(Self::User),
            Some("system") => system(raw).map(Self::System),
            Some("attachment") => attachment(raw),
            Some(
                "ai-title"
                | "api-request"
                | "api-request-blob"
                | "api-request-route"
                | "api-request-shape"
                | "atis-latch"
                | "call-started"
                | "cost-state"
                | "file-history-snapshot"
                | "last-prompt"
                | "mode"
                | "permission-mode"
                | "progress"
                | "queue-operation"
                | "summary"
                | "tools-used",
            ) => Some(Self::Bookkeeping),
            _ => None,
        };
        line.unwrap_or(Self::Unknown)
    }
}

fn read<T: for<'de> Deserialize<'de>>(raw: &Object) -> Option<Written<T>> {
    Written::deserialize(raw).ok()
}

fn assistant(raw: &Object) -> Option<AssistantLine> {
    let Written {
        uuid: Id(uuid),
        origin,
        is_api_error_message,
        rest: Answer { message },
        ..
    } = read(raw)?;
    let (mut content, mut actions) = (Vec::new(), Vec::new());
    for block in message.content {
        match Block::deserialize(&block) {
            Ok(Block::ToolUse {
                id: Id(id),
                name,
                input,
            }) => {
                content.push(AtifContent::ActionId(id.clone()));
                actions.push(AtifAction {
                    action_id: id,
                    canonical: canonical(&name, &input),
                    name: Some(name),
                    arguments: Some(input),
                    start_time: Some(origin.timestamp),
                    ..AtifAction::default()
                });
            }
            block_read => content.push(to_content(block_read.ok(), block)?),
        }
    }
    // The harness writes an answer of its own when the provider gave none.
    let is_real = message.model != "<synthetic>";
    Some(AssistantLine {
        uuid,
        origin,
        response_id: message.id.0,
        model: is_real.then_some(AtifModel {
            name: message.model,
        }),
        content,
        actions,
        stop_reason: if is_api_error_message {
            Some("errored".to_owned())
        } else {
            message.stop_reason.map(stop_reason)
        },
        metrics: message.usage.map(metrics),
    })
}

fn user(raw: &Object) -> Option<UserLine> {
    let Written {
        uuid: Id(uuid),
        origin,
        is_meta,
        is_compact_summary,
        tool_use_result,
        rest: Told { message },
        ..
    } = read(raw)?;
    let (mut results, mut said) = (Vec::new(), Vec::new());
    match message.content {
        Content::Text(text) => said.push(AtifContent::Text(text)),
        Content::Blocks(blocks) => {
            for block in blocks {
                match Block::deserialize(&block) {
                    Ok(Block::ToolResult {
                        tool_use_id,
                        is_error,
                        content,
                    }) => results.push(ToolResult {
                        action_id: tool_use_id.0,
                        errored: is_error,
                        output: output(content)?,
                    }),
                    block_read => said.push(to_content(block_read.ok(), block)?),
                }
            }
        }
        Content::Nothing => return None,
    }
    let is_empty = results.is_empty() && said.is_empty();
    if is_empty || results.len() > MOST_RESULTS {
        return None;
    }
    let words = match said.as_slice() {
        [] => None,
        [AtifContent::Text(summary)] if is_compact_summary => Some(Words::Summary(summary.clone())),
        _ if is_meta => Some(Words::Of(AtifSource::System, said)),
        _ => Some(Words::Of(AtifSource::User, said)),
    };
    let child = tool_use_result
        .as_ref()
        .and_then(|result| Id::deserialize(result.get("agentId")?).ok())
        .map(|Id(child)| child);
    Some(UserLine {
        uuid,
        origin,
        results,
        words,
        child,
    })
}

/// What a person wrote while the agent worked, with the id that `geo` gave it, or a note of the
/// harness.
fn attachment(raw: &Object) -> Option<Line> {
    let Written {
        origin,
        rest: Attached { attachment },
        ..
    } = read(raw)?;
    let Attachment::QueuedCommand {
        prompt,
        source_uuid: Id(uuid),
    } = attachment
    else {
        return Some(Line::Bookkeeping);
    };
    Some(Line::User(UserLine {
        uuid,
        origin,
        results: Vec::new(),
        words: Some(Words::Of(AtifSource::User, output(prompt)?)),
        child: None,
    }))
}

fn system(raw: &Object) -> Option<SystemLine> {
    let Written {
        uuid: Id(uuid),
        origin,
        rest: System::CompactBoundary { compact_metadata },
        ..
    } = read(raw)?;
    let trigger = match compact_metadata.trigger.as_str() {
        "auto" => "limit".to_owned(),
        _ => compact_metadata.trigger,
    };
    Some(SystemLine {
        uuid,
        origin,
        compaction: AtifCompaction {
            trigger: Some(trigger),
            summary: None,
            tokens_before: compact_metadata.pre_tokens,
            tokens_after: compact_metadata.post_tokens,
        },
    })
}

fn output(content: Content) -> Option<Vec<AtifContent>> {
    match content {
        Content::Text(text) => Some(vec![AtifContent::Text(text)]),
        Content::Blocks(blocks) => blocks
            .into_iter()
            .map(|block| to_content(Block::deserialize(&block).ok(), block))
            .collect(),
        Content::Nothing => Some(Vec::new()),
    }
}

/// None when the block is not even an object.
fn to_content(block: Option<Block>, raw: Value) -> Option<AtifContent> {
    let content = match block {
        Some(Block::Text { text }) => AtifContent::Text(text),
        Some(Block::Thinking {
            thinking,
            signature,
        }) => AtifContent::Reasoning(AtifReasoning {
            text: Some(thinking),
            signature,
        }),
        Some(Block::RedactedThinking { data }) => AtifContent::Reasoning(AtifReasoning {
            text: None,
            signature: Some(data),
        }),
        Some(
            Block::Image {
                source: Media::Base64 { media_type, data },
            }
            | Block::Document {
                source: Media::Base64 { media_type, data },
            },
        ) => AtifContent::Source(AtifMedia {
            uri: format!("data:{media_type};base64,{data}"),
            media_type,
        }),
        Some(Block::ToolUse { .. } | Block::ToolResult { .. }) | None => {
            AtifContent::Data(serde_json::from_value(raw).ok()?)
        }
    };
    Some(content)
}

fn canonical(name: &str, input: &Object) -> Option<AtifCanonical> {
    let text = |field| Some(input.get(field)?.as_str()?.to_owned());
    match name {
        "Bash" => Some(AtifCanonical::ShellCommand {
            command: text("command")?,
        }),
        "Read" => Some(AtifCanonical::FileRead {
            path: text("file_path")?,
        }),
        "Write" => Some(AtifCanonical::FileWrite {
            path: text("file_path")?,
            operation: None,
        }),
        "Edit" => Some(AtifCanonical::FileWrite {
            path: text("file_path")?,
            operation: Some(AtifFileWrite::Edit),
        }),
        "Skill" => Some(AtifCanonical::SkillActivate {
            skill_name: text("skill")?,
        }),
        _ => None,
    }
}

fn stop_reason(reason: String) -> String {
    let known = match reason.as_str() {
        "end_turn" | "stop_sequence" => "completed",
        "tool_use" => "tools",
        "refusal" => "refused",
        "model_context_window_exceeded" => "context_limit",
        _ => return reason,
    };
    known.to_owned()
}

const fn metrics(usage: Usage) -> AtifMetrics {
    let Usage {
        input_tokens,
        output_tokens,
        cache_read_input_tokens,
        cache_creation_input_tokens,
    } = usage;
    AtifMetrics {
        input_tokens: input_tokens
            .saturating_add(cache_read_input_tokens)
            .saturating_add(cache_creation_input_tokens),
        output_tokens,
        cache_read_tokens: cache_read_input_tokens,
        cache_write_tokens: cache_creation_input_tokens,
    }
}

const PREVIEW_END: &str = "</persisted-output>";

/// The file with the whole result, when the agent saw only its start.
pub(super) fn large_result(session: &str, text: &str) -> Option<String> {
    let about = text.strip_prefix("<persisted-output>\n")?;
    let (_, rest) = about.split_once("saved to: ")?;
    let (_, file) = rest.lines().next()?.rsplit_once("/tool-results/")?;
    Some(format!("{session}/tool-results/{file}"))
}

/// The start of a large result, and what the harness says after it.
pub(super) fn preview(content: AtifContent) -> (AtifContent, Option<AtifContent>) {
    if let AtifContent::Text(text) = &content
        && let Some((start, after)) = text.rsplit_once(PREVIEW_END)
        && !after.trim().is_empty()
    {
        let start = AtifContent::Text(format!("{start}{PREVIEW_END}"));
        return (start, Some(AtifContent::Text(after.to_owned())));
    }
    (content, None)
}
