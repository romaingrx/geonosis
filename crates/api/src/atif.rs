//! The part of ATIF v2.0, an open format for the work of agents, that core writes. See
//! <https://atif.harborframework.com/spec/v2.0>.
//!
//! A conversation is a stream of events to which core only adds.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use utoipa::ToSchema;

use crate::times::Timestamp;

/// Any JSON object.
pub type Object = Map<String, Value>;

/// One line of a file.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum AtifRecord {
    /// The first line.
    Meta { meta: AtifMeta },
    Event {
        /// An agent of its own, such as one for a skill, has its own.
        trajectory_id: String,
        event: Box<AtifEvent>,
    },
    /// What has no place in an event.
    #[serde(rename = "extension")]
    Extra {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        trajectory_id: Option<String>,
        extension: AtifExtension,
    },
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifMeta {
    pub schema_version: AtifVersion,
    pub document_type: AtifDocument,
    #[schema(value_type = Object)]
    pub extensions: Object,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
pub enum AtifVersion {
    #[serde(rename = "ATIF-v2.0")]
    V2_0,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifDocument {
    Events,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifExtension {
    /// Who says what `data` means.
    pub namespace: String,
    #[schema(value_type = Object)]
    pub data: Object,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
pub struct AtifEvent {
    pub event_id: String,
    pub timestamp: Timestamp,
    /// Events with the same one belong to one answer of the model.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub response_id: Option<String>,
    #[serde(flatten)]
    pub change: AtifChange,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifChange {
    Trajectory(AtifTrajectory),
    Step(AtifStep),
    /// Adds to the action of an earlier step.
    Action(AtifAction),
}

/// What is known by now about an agent.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifTrajectory {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<AtifAgent>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub environments: Vec<AtifEnvironment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_trajectory_id: Option<String>,
    /// The tool that started it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_action_id: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifAgent {
    /// The harness.
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifEnvironment {
    /// The folder that the agent works in.
    pub cwd: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifSource {
    User,
    Agent,
    /// The harness itself.
    System,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifStep {
    pub source: AtifSource,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<AtifModel>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub content: Vec<AtifContent>,
    /// Those that `content` names.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<AtifAction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stop_reason: Option<String>,
    /// Of the whole answer until now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metrics: Option<AtifMetrics>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compaction: Option<AtifCompaction>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifModel {
    pub name: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifContent {
    Text(String),
    Reasoning(AtifReasoning),
    /// What ATIF has no name for.
    #[schema(value_type = Object)]
    Data(Object),
    Source(AtifMedia),
    ActionId(String),
}

/// The provider can hide the text, and then only signs it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifReasoning {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifMedia {
    pub media_type: String,
    /// Can hold the whole file, as a `data:` URI.
    pub uri: String,
}

/// A tool, what the agent asked of it, or what came back.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifAction {
    pub action_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schema(value_type = Option<Object>)]
    pub arguments: Option<Object>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canonical: Option<AtifCanonical>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub errored: Option<bool>,
    /// Comes after the output of the events before it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub output: Vec<AtifContent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_time: Option<Timestamp>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_time: Option<Timestamp>,
}

/// What a tool does, whatever its harness calls it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifCanonical {
    ShellCommand {
        command: String,
    },
    FileRead {
        path: String,
    },
    FileWrite {
        path: String,
        /// None when the file could have existed before.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        operation: Option<AtifFileWrite>,
    },
    SkillActivate {
        skill_name: String,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AtifFileWrite {
    Edit,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
#[expect(clippy::struct_field_names, reason = "the names of ATIF")]
pub struct AtifMetrics {
    /// With those from and for the cache.
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cache_read_tokens: u64,
    pub cache_write_tokens: u64,
}

/// The harness made the context shorter.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifCompaction {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trigger: Option<String>,
    /// What the agent reads instead of what came before.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens_before: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tokens_after: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AtifPage {
    pub items: Vec<AtifRecord>,
    /// The cursor of what comes after these, also when nothing did yet.
    pub next: String,
    /// False when core could not translate all that it has of the conversation.
    pub is_current: bool,
}
