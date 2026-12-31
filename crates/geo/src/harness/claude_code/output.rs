use serde::Deserialize;
use serde_json::Value;

use crate::harness::{Ending, Event, Finished, HarnessError, OnEvent, ToolStatus, micro_usd};

/// The name that Claude Code gives to messages of its own.
const NO_MODEL: &str = "<synthetic>";

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum Line {
    Assistant {
        message: Answer,
    },
    User {
        message: Message,
    },
    Result(Summary),
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
pub(super) struct Answer {
    model: String,
    content: Content,
}

#[derive(Deserialize)]
pub(super) struct Message {
    content: Content,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Content {
    Blocks(Vec<Block>),
    Text(#[expect(dead_code, reason = "only its type counts")] String),
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Block {
    ToolUse {
        id: String,
        name: String,
    },
    ToolResult {
        tool_use_id: String,
        is_error: Option<bool>,
    },
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
pub(super) struct Summary {
    is_error: bool,
    /// Missing when it stopped for a reason of its own.
    #[serde(default)]
    result: String,
    #[serde(default)]
    errors: Vec<String>,
    structured_output: Option<Value>,
    stop_reason: Option<StopReason>,
    total_cost_usd: f64,
}

#[derive(Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum StopReason {
    Refusal,
    #[serde(other)]
    Other,
}

pub(super) struct Output {
    has_schema: bool,
    model: Option<String>,
    summary: Option<Summary>,
}

impl Output {
    pub(super) const fn new(has_schema: bool) -> Self {
        Self {
            has_schema,
            model: None,
            summary: None,
        }
    }

    pub(super) fn read(&mut self, line: Line, on_event: &mut OnEvent<'_>) {
        match line {
            Line::Assistant { message } => {
                if message.model != NO_MODEL {
                    self.model = Some(message.model);
                }
                message.content.report(on_event);
            }
            Line::User { message } => message.content.report(on_event),
            Line::Result(summary) => self.summary = Some(summary),
            Line::Other => {}
        }
    }

    pub(super) fn finished(self) -> Result<Finished, HarnessError> {
        let Some(summary) = self.summary else {
            return Err(HarnessError::Broken("it ended without a result".to_owned()));
        };
        let ending = if summary.stop_reason == Some(StopReason::Refusal) {
            Ending::Refused
        } else if summary.is_error {
            let reasons = [vec![summary.result], summary.errors].concat();
            return Err(HarnessError::Broken(reasons.join("\n")));
        } else if self.has_schema {
            let Some(answer) = summary.structured_output else {
                let reason = format!("no answer in the wanted shape: {}", summary.result);
                return Err(HarnessError::Broken(reason));
            };
            Ending::Answered(answer.to_string())
        } else {
            Ending::Answered(summary.result)
        };
        Ok(Finished {
            ending,
            model: self.model,
            cost_micro_usd: Some(micro_usd(summary.total_cost_usd)?),
        })
    }
}

impl Content {
    fn report(self, on_event: &mut OnEvent<'_>) {
        let Self::Blocks(blocks) = self else {
            return;
        };
        for block in blocks {
            match block {
                Block::ToolUse { id, name } => on_event(Event::ToolCall { id, name }),
                Block::ToolResult {
                    tool_use_id,
                    is_error,
                } => on_event(Event::ToolCallUpdate {
                    id: tool_use_id,
                    status: if is_error == Some(true) {
                        ToolStatus::Failed
                    } else {
                        ToolStatus::Completed
                    },
                }),
                Block::Other => {}
            }
        }
    }
}
