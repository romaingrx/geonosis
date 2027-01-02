//! The driver, with a script in the place of Claude Code. Its lines are recorded from version
//! 2.1.358, without the fields that nobody reads. The real one runs in the tests of the gateway.

use std::{
    fs, future::pending, os::unix::fs::PermissionsExt as _, path::PathBuf, process::Command,
    sync::Mutex, time::Duration,
};

use async_trait::async_trait;
use geo::{
    harness::{
        ClaudeCode, Ending, Event, Finished, Gateway, Harness as _, HarnessError, Inbox, Message,
        Model, OnEvent, Task, ToolStatus,
    },
    token::TokenFile,
};
use serde_json::{Value, json};
use tokio::{
    select,
    time::{sleep, timeout},
};
use uuid::Uuid;

const START: &str = r#"{"type":"system","subtype":"init","model":"claude-asked"}"#;
const MESSAGE: &str = r#"{"type":"assistant","message":{"model":"claude-answered","content":[]}}"#;
const OWN_MESSAGE: &str = r#"{"type":"assistant","message":{"model":"<synthetic>","content":[]}}"#;
const TOOLS: &str = r#"{"type":"assistant","message":{"model":"claude-answered","content":[{"type":"thinking","thinking":""},{"type":"tool_use","id":"toolu_1","name":"Bash","input":{"command":"ls"}},{"type":"tool_use","id":"toolu_2","name":"Read","input":{"file_path":"a"}}]}}"#;
const TOOL_RESULTS: &str = r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"a","is_error":null},{"type":"tool_result","tool_use_id":"toolu_2","content":"no such file","is_error":true}]}}"#;
const TEXT: &str = r#"{"type":"user","message":{"role":"user","content":"Use the skill"}}"#;
const UNKNOWN: &str = r#"{"type":"new_kind","message":7}"#;
const DONE: &str = r#"{"type":"result","subtype":"success","is_error":false,"stop_reason":"end_turn","total_cost_usd":0.00036799999999999995,"result":"","structured_output":{"summary":"All done"}}"#;
const ONLY_WORDS: &str = r#"{"type":"result","subtype":"success","is_error":false,"stop_reason":"end_turn","total_cost_usd":0.00036799999999999995,"result":"All done"}"#;
const REFUSED: &str = r#"{"type":"result","subtype":"success","is_error":true,"stop_reason":"refusal","total_cost_usd":0.5,"result":"API Error: flagged"}"#;
const IN_SHAPE: &str = r#"{"type":"result","subtype":"success","is_error":false,"stop_reason":"tool_use","total_cost_usd":0,"result":"{\"summary\":\"s\"}","structured_output":{"summary":"s"}}"#;
const NEVER_IN_SHAPE: &str = r#"{"type":"result","subtype":"error_max_structured_output_retries","is_error":true,"stop_reason":"tool_use","total_cost_usd":0,"errors":["Failed to provide valid structured output after 5 attempts"]}"#;
const NOT_SIGNED_IN: &str = r#"{"type":"result","subtype":"success","is_error":true,"stop_reason":"stop_sequence","total_cost_usd":0,"result":"API Error: 401 no"}"#;

/// One line of the input.
const READ: &str = "IFS= read -r line; printf '%s\\n' \"$line\"";

/// Messages for the agent: some come while it works, and some after its answers.
#[derive(Default)]
struct Written {
    at_work: Mutex<Vec<Message>>,
    after_answers: Mutex<Vec<Message>>,
}

#[async_trait]
impl Inbox for Written {
    async fn next(&self) -> Message {
        let message = self.at_work.lock().unwrap().pop();
        match message {
            Some(message) => message,
            None => pending().await,
        }
    }

    async fn last(&self) -> Option<Message> {
        self.after_answers.lock().unwrap().pop()
    }
}

fn message(number: u128) -> Message {
    Message {
        id: Uuid::from_u128(number),
        prompt: format!("Message {number}"),
    }
}

fn text_of(line: &Value) -> &str {
    let text = line.pointer("/message/content/0/text");
    text.unwrap().as_str().unwrap()
}

/// A script that says that the agent reads the message whose line it has.
const REPLAY: &str = r#"printf '%s\n' "$line" | sed 's/^{/{"isReplay":true,/'"#;

struct Pod {
    folder: PathBuf,
    task: Task,
}

impl Pod {
    fn new(name: &str) -> Self {
        let folder = PathBuf::from(env!("CARGO_TARGET_TMPDIR"))
            .join("claude_code")
            .join(name);
        if folder.exists() {
            fs::remove_dir_all(&folder).unwrap();
        }
        fs::create_dir_all(&folder).unwrap();
        let token = folder.join("token");
        fs::write(&token, "secret-token").unwrap();
        let task = Task {
            prompt: "Fold constants".to_owned(),
            folder: folder.clone(),
            schema: json!({"type": "object"}),
            model: Model {
                name: "claude-asked".to_owned(),
                effort: Some("high".to_owned()),
                gateway: Gateway {
                    url: "http://gateway".to_owned(),
                    token: TokenFile::new(token),
                },
            },
            tools: None,
        };
        Self { folder, task }
    }

    async fn work(&self, lines: &[&str]) -> Result<Finished, HarnessError> {
        let lines = lines.join("\n");
        self.run(&format!(
            "echo \"$@\" > arguments; env > environment; {READ} > prompt\ncat <<'END'\n{lines}\nEND"
        ))
        .await
    }

    async fn run(&self, script: &str) -> Result<Finished, HarnessError> {
        self.watch(script, &mut |_| {}).await
    }

    async fn watch(
        &self,
        script: &str,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        self.talk(script, &Written::default(), on_event).await
    }

    async fn talk(
        &self,
        script: &str,
        inbox: &Written,
        on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        let program = self.folder.join("claude");
        let script = format!("#!/bin/sh\n{script}\n");
        fs::write(&program, script).unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        ClaudeCode::new(program)
            .work(&self.task, inbox, on_event)
            .await
    }

    fn read(&self, name: &str) -> String {
        fs::read_to_string(self.folder.join(name)).unwrap()
    }
}

#[tokio::test]
async fn reports_the_model_that_answered_and_the_cost() {
    let pod = Pod::new("done");
    let finished = pod
        .work(&[START, MESSAGE, OWN_MESSAGE, DONE])
        .await
        .unwrap();
    let expected = Finished {
        ending: Ending::Answered(r#"{"summary":"All done"}"#.to_owned()),
        model: Some("claude-answered".to_owned()),
        cost_micro_usd: Some(368),
    };
    assert_eq!(finished, expected);
    let prompt: Value = serde_json::from_str(&pod.read("prompt")).unwrap();
    assert_eq!(text_of(&prompt), "Fold constants");
    assert!(pod.read("arguments").contains("--effort high"));
}

#[tokio::test]
async fn the_agent_gets_the_place_of_the_token_and_never_the_token() {
    let pod = Pod::new("token");
    pod.work(&[MESSAGE, DONE]).await.unwrap();
    for place in ["arguments", "environment"] {
        assert!(!pod.read(place).contains("secret-token"), "{place}");
    }
    let place = format!(
        "GEONOSIS_GATEWAY_TOKEN_FILE={}",
        pod.folder.join("token").display()
    );
    assert!(pod.read("environment").contains(&place));
}

#[tokio::test]
async fn a_refusal_is_no_error_and_has_a_cost() {
    let finished = Pod::new("refused")
        .work(&[MESSAGE, OWN_MESSAGE, REFUSED])
        .await
        .unwrap();
    assert_eq!(finished.ending, Ending::Refused);
    assert_eq!(finished.cost_micro_usd, Some(500_000));
}

#[tokio::test]
async fn an_answer_in_the_wanted_shape_is_json() {
    let pod = Pod::new("in_shape");
    let finished = pod.work(&[MESSAGE, IN_SHAPE]).await.unwrap();
    let answer = Ending::Answered(r#"{"summary":"s"}"#.to_owned());
    assert_eq!(finished.ending, answer);
    let schema = r#"--json-schema {"type":"object"}"#;
    assert!(pod.read("arguments").contains(schema));

    let never = pod.work(&[MESSAGE, NEVER_IN_SHAPE]).await;
    let reason = never.unwrap_err().to_string();
    assert!(reason.contains("after 5 attempts"), "{reason}");
    let words = pod.work(&[MESSAGE, ONLY_WORDS]).await;
    let missing = words.unwrap_err().to_string();
    assert!(
        missing.contains("no answer in the wanted shape"),
        "{missing}"
    );
}

#[tokio::test]
async fn an_end_without_a_result_is_an_error() {
    let cause = |ended: Result<Finished, HarnessError>| ended.unwrap_err().to_string();
    let broken = Pod::new("broken").work(&[START, NOT_SIGNED_IN]).await;
    assert!(cause(broken).contains("401 no"));
    let cut_off = Pod::new("cut_off").work(&[START, MESSAGE]).await;
    assert!(cause(cut_off).contains("without a result"));
}

#[tokio::test]
async fn an_end_before_the_whole_prompt_is_read_keeps_its_reason() {
    let mut pod = Pod::new("early");
    pod.task.prompt = "Fold constants ".repeat(100_000);
    let ended = pod.run(&format!("cat <<'END'\n{NOT_SIGNED_IN}\nEND")).await;
    assert!(ended.unwrap_err().to_string().contains("401 no"));
}

#[tokio::test]
async fn the_agent_ends_when_nobody_waits_for_it() {
    let pod = Pod::new("dropped");
    let wait_until = async |script: &str| {
        while !Command::new("sh")
            .args(["-c", script])
            .current_dir(&pod.folder)
            .status()
            .unwrap()
            .success()
        {
            sleep(Duration::from_millis(20)).await;
        }
    };
    select! {
        ended = pod.run("echo $$ > new; mv new pid; exec sleep 60") => panic!("{ended:?}"),
        () = wait_until("test -e pid") => {}
    }
    timeout(Duration::from_secs(5), wait_until("! kill -0 $(cat pid)"))
        .await
        .unwrap();
}

#[tokio::test]
async fn tells_of_a_tool_before_the_agent_goes_on() {
    let pod = Pod::new("tools");
    let mut events = Vec::new();
    let script = format!(
        "echo '{START}'; echo '{TOOLS}'
        until test -e toolu_2; do sleep 0.01; done
        echo '{TOOL_RESULTS}'
        until test -e toolu_2_ended; do sleep 0.01; done
        echo '{TEXT}'; echo '{UNKNOWN}'; echo '{DONE}'"
    );
    let mut lines = 0_usize;
    let mut on_event = |event| {
        let seen = match &event {
            Event::Output => {
                lines = lines.saturating_add(1);
                return;
            }
            Event::ToolCall { id, .. } => id.clone(),
            Event::ToolCallUpdate { id, .. } => format!("{id}_ended"),
            Event::MessageRead { id } => id.to_string(),
        };
        fs::write(pod.folder.join(seen), "").unwrap();
        events.push(event);
    };
    timeout(Duration::from_secs(5), pod.watch(&script, &mut on_event))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(lines, 6);
    let call = |id: &str, name: &str| Event::ToolCall {
        id: id.to_owned(),
        name: name.to_owned(),
    };
    let update = |id: &str, status| Event::ToolCallUpdate {
        id: id.to_owned(),
        status,
    };
    assert_eq!(
        events,
        [
            call("toolu_1", "Bash"),
            call("toolu_2", "Read"),
            update("toolu_1", ToolStatus::Completed),
            update("toolu_2", ToolStatus::Failed),
        ]
    );
}

#[tokio::test]
async fn the_last_answer_counts_when_a_message_comes_after_the_first() {
    let pod = Pod::new("messages");
    let first = IN_SHAPE.replace("summary", "first");
    let inbox = Written {
        at_work: vec![message(1)].into(),
        after_answers: vec![message(2)].into(),
    };
    // The agent reads the first message only after an answer, so that answer does not count.
    let script = format!(
        "{READ} > inputs; {READ} >> inputs; echo '{first}'
        {REPLAY}; echo '{first}'
        {READ} >> inputs; {REPLAY}; echo '{DONE}'
        cat >> inputs"
    );
    let mut read = Vec::new();
    let mut on_event = |event| {
        if let Event::MessageRead { id } = event {
            read.push(id.as_u128());
        }
    };
    let finished = timeout(
        Duration::from_secs(5),
        pod.talk(&script, &inbox, &mut on_event),
    );
    let answer = Ending::Answered(r#"{"summary":"All done"}"#.to_owned());
    assert_eq!(finished.await.unwrap().unwrap().ending, answer);
    assert_eq!(read, [1, 2]);

    let inputs = pod.read("inputs");
    let inputs: Vec<Value> = inputs
        .lines()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect();
    let texts: Vec<_> = inputs.iter().map(text_of).collect();
    assert_eq!(texts, ["Fold constants", "Message 1", "Message 2"]);
    assert_eq!(inputs[1]["uuid"], json!(Uuid::from_u128(1)));
}

/// Claude Code joins two that wait together, and then the first one has no place of its own.
#[tokio::test]
async fn the_agent_gets_a_message_only_after_it_read_the_last_one() {
    let pod = Pod::new("one_by_one");
    let inbox = Written {
        at_work: vec![message(2), message(1)].into(),
        ..Written::default()
    };
    let script = format!(
        "{READ} > inputs; {READ} >> inputs; first=$line
        timeout 0.5 cat > early; line=$first; {REPLAY}; {READ} >> inputs; {REPLAY}; echo '{DONE}'; cat > rest"
    );
    let mut ignore = |_| {};
    let finished = pod.talk(&script, &inbox, &mut ignore);
    let finished = timeout(Duration::from_secs(5), finished).await;
    finished.unwrap().unwrap();
    assert_eq!(pod.read("inputs").lines().count(), 3);
    assert_eq!(pod.read("early"), "");
}

#[tokio::test]
async fn a_failed_agent_gets_no_more_messages() {
    let pod = Pod::new("failed");
    let inbox = Written {
        after_answers: vec![message(1)].into(),
        ..Written::default()
    };
    let script = format!("{READ}> prompt; echo '{NOT_SIGNED_IN}'; cat > rest");
    let mut ignore = |_| {};
    let ended = pod.talk(&script, &inbox, &mut ignore);
    let ended = timeout(Duration::from_secs(5), ended).await;
    let reason = ended.unwrap().unwrap_err().to_string();
    assert!(reason.contains("401 no"), "{reason}");
    assert_eq!(pod.read("rest"), "");
}

#[test]
fn an_event_stays_on_its_line_of_the_log() {
    let event = Event::ToolCall {
        id: "toolu_1".to_owned(),
        name: "Bash\ntoolu_1 completed".to_owned(),
    };
    assert_eq!(event.to_string().lines().count(), 1);
}
