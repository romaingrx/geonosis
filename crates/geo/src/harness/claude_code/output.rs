use serde::Deserialize;

use crate::harness::{Ending, Finished, HarnessError, micro_usd};

/// The name that Claude Code gives to messages of its own.
const NO_MODEL: &str = "<synthetic>";

/// There are more kinds, and more fields.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum Line {
    Assistant {
        message: Message,
    },
    Result(Summary),
    #[serde(other)]
    Other,
}

#[derive(Deserialize)]
pub(super) struct Message {
    model: String,
}

#[derive(Deserialize)]
pub(super) struct Summary {
    is_error: bool,
    /// Missing when it stopped for a reason of its own.
    #[serde(default)]
    result: String,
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

pub(super) fn finished(lines: Vec<Line>) -> Result<Finished, HarnessError> {
    let mut model = None;
    let mut summary = None;
    for line in lines {
        match line {
            Line::Assistant { message } if message.model != NO_MODEL => model = Some(message.model),
            Line::Result(last) => summary = Some(last),
            Line::Assistant { .. } | Line::Other => {}
        }
    }
    let Some(summary) = summary else {
        return Err(HarnessError::Broken("it ended without a result".to_owned()));
    };
    let ending = if summary.stop_reason == Some(StopReason::Refusal) {
        Ending::Refused
    } else if summary.is_error {
        return Err(HarnessError::Broken(summary.result));
    } else {
        Ending::Answered(summary.result)
    };
    Ok(Finished {
        ending,
        model,
        cost_micro_usd: Some(micro_usd(summary.total_cost_usd)?),
    })
}
