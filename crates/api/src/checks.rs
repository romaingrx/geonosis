//! What the pod with the hidden checks and the pod with the product say to each other.
//!
//! The checks never link the product, because its code could read or stop them. They
//! ask, and compare the answer on their own side. So a question never holds what the
//! checks expect.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Where the pod with the product answers. The network of the pods spells it again.
pub const PRODUCT_PORT: u16 = 4003;

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Question {
    /// Runs the product as a user does.
    Command {
        arguments: Vec<String>,
        input: String,
        files: Vec<File>,
    },
    /// Calls a library. The product brings a small program for it, its adapter, which
    /// reads this value and prints another one.
    Adapter { value: Value },
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct File {
    /// Relative to the folder in which the command runs.
    pub path: String,
    pub text: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Answer {
    Exited {
        code: i32,
        output: String,
        errors: String,
    },
    Returned {
        value: Value,
    },
    /// The product did not start, crashed or took too long. A check never takes this
    /// for a pass.
    Nothing {
        reason: String,
    },
}
