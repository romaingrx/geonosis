//! Claude Code adds a line to a file for each block of an answer and for each result. An agent
//! of a skill has its own file, and so has a large result.

mod lines;

use std::{collections::BTreeMap, mem};

use api::{
    atif::{
        AtifAction, AtifAgent, AtifChange, AtifCompaction, AtifContent, AtifEnvironment, AtifEvent,
        AtifRecord, AtifSource, AtifStep, AtifTrajectory, Object,
    },
    checks::FilePath,
    runs::KeptPiece,
    times::Timestamp,
};
use serde_json::{Value, json};

use self::lines::{AssistantLine, Line, Origin, SystemLine, ToolResult, UserLine, Words};
use super::records::{self, Kind, extra};

const NAMESPACE: &str = "com.anthropic.claude-code";

/// Core parses no more at once. A longer line becomes several unknown ones.
const MOST_LINE_BYTES: usize = 1 << 24;

/// A reader of JSON refuses 128, and a record adds some around the line.
const MOST_LEVELS: usize = 100;

#[derive(Default)]
pub(super) struct ClaudeCode {
    agents: BTreeMap<String, Agent>,
    large_results: BTreeMap<String, LargeResult>,
}

/// The one of a file.
struct Agent {
    id: String,
    /// The folder of the session, for what belongs to it.
    session: String,
    parent: Option<String>,
    is_started: bool,
    /// The start of a line whose end did not come yet.
    line: String,
}

enum LargeResult {
    /// No line named it yet.
    Waiting(Vec<String>),
    Named {
        about: About,
        /// How many parts of it came.
        parts: u32,
        /// What the agent saw of it.
        preview: AtifContent,
    },
}

/// The result that a tool gave.
struct About {
    trajectory_id: String,
    action_id: String,
    event_id: String,
    timestamp: Timestamp,
}

impl ClaudeCode {
    pub(super) fn take(&mut self, piece: KeptPiece) -> Vec<AtifRecord> {
        let mut records = Vec::new();
        match piece {
            KeptPiece::Text { file, text } => self.text(&file, text, &mut records),
            KeptPiece::Broken => {
                // It can hold the end of a line, so the next one starts on its own.
                self.end_lines(&mut records);
                records.push(records::broken());
            }
            KeptPiece::End => {}
        }
        records
    }

    fn text(&mut self, file: &FilePath, text: String, records: &mut Vec<AtifRecord>) {
        let file = file.as_str();
        if file.contains("/tool-results/") {
            match self.large_results.get_mut(file) {
                Some(LargeResult::Waiting(texts)) => texts.push(text),
                Some(LargeResult::Named { .. }) => self.add_to_result(file, text, records),
                None => {
                    let waiting = LargeResult::Waiting(vec![text]);
                    self.large_results.insert(file.to_owned(), waiting);
                }
            }
            return;
        }
        if !self.agents.contains_key(file) {
            let Some(agent) = Agent::of(file) else {
                records.push(unnamed(file, text));
                return;
            };
            self.agents.insert(file.to_owned(), agent);
        }
        for part in text.split_inclusive('\n') {
            let Some(agent) = self.agents.get_mut(file) else {
                return;
            };
            agent.line.push_str(part);
            if part.ends_with('\n') || agent.line.len() > MOST_LINE_BYTES {
                let line = mem::take(&mut agent.line);
                self.line(file, &line, records);
            }
        }
    }

    fn end_lines(&mut self, records: &mut Vec<AtifRecord>) {
        let files: Vec<_> = self.agents.keys().cloned().collect();
        for file in files {
            if let Some(agent) = self.agents.get_mut(&file) {
                let line = mem::take(&mut agent.line);
                self.line(&file, &line, records);
            }
        }
    }

    pub(super) fn finish(&mut self) -> Vec<AtifRecord> {
        let mut records = Vec::new();
        self.end_lines(&mut records);
        for (file, result) in mem::take(&mut self.large_results) {
            match result {
                LargeResult::Waiting(texts) => {
                    records.extend(texts.into_iter().map(|text| unnamed(&file, text)));
                }
                LargeResult::Named {
                    about,
                    parts: 0,
                    preview,
                } => records.push(about.more("preview", preview)),
                LargeResult::Named { .. } => {}
            }
        }
        records
    }

    fn line(&mut self, file: &str, text: &str, records: &mut Vec<AtifRecord>) {
        let Some(agent) = self.agents.get_mut(file) else {
            return;
        };
        if text.trim().is_empty() {
            return;
        }
        let raw = serde_json::from_str::<Object>(text).ok();
        let Some(raw) = raw.filter(|raw| raw.values().all(|value| levels(value) < MOST_LEVELS))
        else {
            let data = Object::from_iter([("text".to_owned(), json!(text))]);
            records.push(extension(Some(agent.id.clone()), Kind::Unknown, data));
            return;
        };
        let parsed = Line::parse(&raw);
        if let Some(origin) = parsed.origin() {
            records.extend(agent.start(origin));
        }
        let id = agent.id.clone();
        match parsed {
            Line::Assistant(line) => records.push(assistant(&id, line)),
            Line::System(line) => records.push(shortened(&id, line)),
            Line::User(line) => {
                let session = agent.session.clone();
                let is_waiting = self.user(&id, &session, line, records);
                if is_waiting {
                    records.push(untranslated(id, Kind::Bookkeeping, raw));
                }
            }
            Line::Bookkeeping => records.push(untranslated(id, Kind::Bookkeeping, raw)),
            Line::Unknown => records.push(untranslated(id, Kind::Unknown, raw)),
        }
    }

    /// Returns whether it names a large result that did not come yet. It may never come.
    fn user(
        &mut self,
        trajectory_id: &str,
        session: &str,
        line: UserLine,
        records: &mut Vec<AtifRecord>,
    ) -> bool {
        let UserLine {
            uuid,
            origin: Origin { timestamp, .. },
            results,
            words,
            child,
        } = line;
        let mut is_waiting = false;
        let mut ids = event_ids(&uuid, results.len(), words.is_some());
        let mut next_id = || ids.next().unwrap_or_else(|| uuid.clone());
        for result in results {
            if let Some(child) = &child {
                records.push(started_by(child, trajectory_id, &result, &uuid, timestamp));
            }
            let about = About {
                trajectory_id: trajectory_id.to_owned(),
                action_id: result.action_id.clone(),
                event_id: next_id(),
                timestamp,
            };
            is_waiting |= self.result(session, about, result, records);
        }
        if let Some(words) = words {
            let change = AtifChange::Step(said(words));
            records.push(event(trajectory_id, next_id(), timestamp, change));
        }
        is_waiting
    }

    /// Returns whether it waits for its file.
    fn result(
        &mut self,
        session: &str,
        about: About,
        result: ToolResult,
        records: &mut Vec<AtifRecord>,
    ) -> bool {
        let mut output = result.output;
        let known = match output.as_slice() {
            [AtifContent::Text(text)] => lines::large_result(session, text),
            _ => None,
        };
        let new = known.filter(|file| {
            let earlier = self.large_results.get(file);
            !matches!(earlier, Some(LargeResult::Named { .. }))
        });
        let large = new.and_then(|file| {
            let (preview, after) = lines::preview(output.pop()?);
            output.extend(after);
            Some((file, preview))
        });
        let action = AtifAction {
            action_id: about.action_id.clone(),
            errored: Some(result.errored),
            output,
            end_time: Some(about.timestamp),
            ..AtifAction::default()
        };
        let (id, time) = (about.event_id.clone(), about.timestamp);
        let change = AtifChange::Action(action);
        records.push(event(&about.trajectory_id, id, time, change));
        let Some((file, preview)) = large else {
            return false;
        };
        let named = LargeResult::Named {
            about,
            parts: 0,
            preview,
        };
        let Some(LargeResult::Waiting(texts)) = self.large_results.insert(file.clone(), named)
        else {
            return true;
        };
        for text in texts {
            self.add_to_result(&file, text, records);
        }
        false
    }

    fn add_to_result(&mut self, file: &str, text: String, records: &mut Vec<AtifRecord>) {
        if let Some(LargeResult::Named { about, parts, .. }) = self.large_results.get_mut(file) {
            *parts = parts.saturating_add(1);
            records.push(about.more(&parts.to_string(), AtifContent::Text(text)));
        }
    }
}

impl About {
    fn more(&self, name: &str, content: AtifContent) -> AtifRecord {
        let action = AtifAction {
            action_id: self.action_id.clone(),
            output: vec![content],
            ..AtifAction::default()
        };
        let id = format!("{}/{name}", self.event_id);
        let change = AtifChange::Action(action);
        event(&self.trajectory_id, id, self.timestamp, change)
    }
}

impl Agent {
    /// None when the file holds no conversation.
    fn of(file: &str) -> Option<Self> {
        let path = file.strip_suffix(".jsonl")?;
        let (session, id, parent) = match path.split_once("/subagents/") {
            None => {
                let (_, id) = path.rsplit_once('/')?;
                (path, id, None)
            }
            Some((session, inside)) => {
                let id = inside.rsplit('/').next()?;
                let (_, parent) = session.rsplit_once('/')?;
                (session, id, Some(parent.to_owned()))
            }
        };
        Some(Self {
            id: id.to_owned(),
            session: session.to_owned(),
            parent,
            is_started: false,
            line: String::new(),
        })
    }

    /// Says once which agent this is.
    fn start(&mut self, origin: &Origin) -> Option<AtifRecord> {
        if mem::replace(&mut self.is_started, true) {
            return None;
        }
        let trajectory = AtifTrajectory {
            agent: Some(AtifAgent {
                name: "claude-code".to_owned(),
                version: origin.version.clone(),
            }),
            environments: origin
                .cwd
                .iter()
                .map(|cwd| AtifEnvironment { cwd: cwd.clone() })
                .collect(),
            parent_trajectory_id: self.parent.clone(),
            parent_action_id: None,
        };
        let id = format!("{}/start", self.id);
        let change = AtifChange::Trajectory(trajectory);
        Some(event(&self.id, id, origin.timestamp, change))
    }
}

fn assistant(trajectory_id: &str, line: AssistantLine) -> AtifRecord {
    let step = AtifStep {
        model: line.model,
        content: line.content,
        actions: line.actions,
        stop_reason: line.stop_reason,
        metrics: line.metrics,
        ..empty_step(AtifSource::Agent)
    };
    let mut event = an_event(line.uuid, line.origin.timestamp, AtifChange::Step(step));
    event.response_id = Some(line.response_id);
    AtifRecord::Event {
        trajectory_id: trajectory_id.to_owned(),
        event: Box::new(event),
    }
}

fn shortened(trajectory_id: &str, line: SystemLine) -> AtifRecord {
    let step = AtifStep {
        compaction: Some(line.compaction),
        ..empty_step(AtifSource::System)
    };
    let change = AtifChange::Step(step);
    event(trajectory_id, line.uuid, line.origin.timestamp, change)
}

/// The line with the result of a tool is the first to say that it started an agent.
fn started_by(
    child: &str,
    trajectory_id: &str,
    result: &ToolResult,
    uuid: &str,
    timestamp: Timestamp,
) -> AtifRecord {
    let trajectory = AtifTrajectory {
        agent: None,
        environments: Vec::new(),
        parent_trajectory_id: Some(trajectory_id.to_owned()),
        parent_action_id: Some(result.action_id.clone()),
    };
    let change = AtifChange::Trajectory(trajectory);
    let id = format!("{uuid}/{child}");
    event(&format!("agent-{child}"), id, timestamp, change)
}

fn said(words: Words) -> AtifStep {
    match words {
        Words::Of(source, content) => AtifStep {
            content,
            ..empty_step(source)
        },
        Words::Summary(summary) => AtifStep {
            compaction: Some(AtifCompaction {
                summary: Some(summary),
                ..AtifCompaction::default()
            }),
            ..empty_step(AtifSource::System)
        },
    }
}

const fn empty_step(source: AtifSource) -> AtifStep {
    AtifStep {
        source,
        model: None,
        content: Vec::new(),
        actions: Vec::new(),
        stop_reason: None,
        metrics: None,
        compaction: None,
    }
}

/// The last event of a line has the id of the line, so that others can name it.
fn event_ids(uuid: &str, results: usize, has_words: bool) -> impl Iterator<Item = String> {
    let count = results.saturating_add(usize::from(has_words));
    (1..=count).map(move |number| {
        if number == count {
            uuid.to_owned()
        } else {
            format!("{uuid}#{number}")
        }
    })
}

const fn an_event(event_id: String, timestamp: Timestamp, change: AtifChange) -> AtifEvent {
    AtifEvent {
        event_id,
        timestamp,
        response_id: None,
        change,
    }
}

fn event(
    trajectory_id: &str,
    event_id: String,
    timestamp: Timestamp,
    change: AtifChange,
) -> AtifRecord {
    AtifRecord::Event {
        trajectory_id: trajectory_id.to_owned(),
        event: Box::new(an_event(event_id, timestamp, change)),
    }
}

fn untranslated(trajectory_id: String, kind: Kind, line: Object) -> AtifRecord {
    let data = Object::from_iter([("line".to_owned(), Value::Object(line))]);
    extension(Some(trajectory_id), kind, data)
}

fn levels(value: &Value) -> usize {
    let inside = match value {
        Value::Array(items) => items.iter().map(levels).max(),
        Value::Object(fields) => fields.values().map(levels).max(),
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => return 0,
    };
    inside.unwrap_or_default().saturating_add(1)
}

/// A file, or a large result, that no line of an agent names.
fn unnamed(file: &str, text: String) -> AtifRecord {
    let data = [("file", json!(file)), ("text", Value::String(text))];
    let data = data.map(|(name, value)| (name.to_owned(), value));
    extension(None, Kind::Bookkeeping, Object::from_iter(data))
}

fn extension(trajectory_id: Option<String>, kind: Kind, data: Object) -> AtifRecord {
    extra(NAMESPACE, trajectory_id, kind, data)
}
