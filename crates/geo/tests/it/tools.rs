//! The tools of an agent, as a harness uses them. The real Claude Code calls them in the tests of
//! the gateway.

use std::{
    io::{self, BufRead as _, BufReader, Lines, Write as _},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::Mutex,
};

use api::{decisions::NewQuestion, runs::Job};
use async_trait::async_trait;
use geo::harness::{
    Ending, Finished, Harness, HarnessError, Inbox, OnEvent, Session, Task, ToolServer,
};
use serde_json::{Value, json};

use crate::{work::do_run, world::World};

/// Keeps the tools that it gets, and refuses the task.
#[derive(Default)]
struct Keeps(Mutex<Option<ToolServer>>);

#[async_trait]
impl Harness for Keeps {
    fn name(&self) -> &'static str {
        "script"
    }

    async fn work(
        &self,
        task: &Task,
        _inbox: &dyn Inbox,
        _on_event: &mut OnEvent<'_>,
    ) -> Result<Finished, HarnessError> {
        (*self.0.lock().unwrap()).clone_from(&task.tools);
        Ok(Finished {
            ending: Ending::Refused,
            model: None,
            cost_micro_usd: None,
        })
    }

    async fn session(&self) -> io::Result<Session> {
        Ok(Session::default())
    }
}

async fn tools_of(world: &World) -> Option<ToolServer> {
    let harness = Keeps::default();
    do_run(world, &harness).await.unwrap();
    harness.0.into_inner().unwrap()
}

struct Client {
    server: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
}

impl Client {
    fn start(server: &ToolServer) -> Self {
        let mut server = Command::new(&server.program)
            .args(&server.arguments)
            .env_clear()
            .envs(&server.environment)
            // Claude Code passes on what the settings of the repo name.
            .env("HTTP_PROXY", "http://127.0.0.1:9")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let input = server.stdin.take().unwrap();
        let output = BufReader::new(server.stdout.take().unwrap()).lines();
        let mut client = Self {
            server,
            input,
            output,
        };
        client.call(
            "initialize",
            &json!({
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "harness", "version": "1"},
            }),
        );
        let started = json!({"jsonrpc": "2.0", "method": "notifications/initialized"});
        writeln!(client.input, "{started}").unwrap();
        client
    }

    fn call(&mut self, method: &str, params: &Value) -> Value {
        let call = json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params});
        writeln!(self.input, "{call}").unwrap();
        let answer = self.output.next().unwrap().unwrap();
        let answer: Value = serde_json::from_str(&answer).unwrap();
        answer.get("result").unwrap().clone()
    }

    /// What the agent reads.
    fn ask(&mut self, arguments: &Value) -> Result<String, String> {
        let call = json!({"name": "ask", "arguments": arguments});
        let result = self.call("tools/call", &call);
        let text = result.pointer("/content/0/text").unwrap();
        let text = text.as_str().unwrap().to_owned();
        if result.get("isError") == Some(&json!(true)) {
            Err(text)
        } else {
            Ok(text)
        }
    }

    fn end(mut self) {
        drop(self.input);
        assert!(self.server.wait().unwrap().success());
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_asks_and_reads_that_no_answer_comes_now() {
    let world = World::new("asks").await;
    let server = tools_of(&world).await.unwrap();
    // Core saved the question, and its answer got lost.
    world.go_silent_for(1);
    let mut client = Client::start(&server);
    let tools = client.call("tools/list", &json!({}));
    assert_eq!(tools["tools"].as_array().unwrap().len(), 1);
    let fields = &tools["tools"][0]["inputSchema"];
    assert_eq!(fields["required"], json!(["question"]));

    let asked = json!({"question": "Which operators of eyJ.eyJ.first-token?", "suggestions": ["eyJ.eyJ.token-7"]});
    let text = client.ask(&asked);
    let text = text.unwrap();
    assert!(text.contains("no answer comes in this run"), "{text}");
    let question = NewQuestion {
        question: "Which operators of [token]?".to_owned(),
        suggestions: vec!["[token]".to_owned()],
    };
    assert_eq!(world.asked(), [question.clone(), question]);
    client.end();
}

#[tokio::test(flavor = "multi_thread")]
async fn an_agent_reads_why_a_question_is_not_saved_and_goes_on() {
    let world = World::new("asks_too_much").await;
    let server = tools_of(&world).await.unwrap();
    let mut client = Client::start(&server);
    let wrong = client.ask(&json!({"query": "Which operators?"}));
    assert!(wrong.unwrap_err().contains("unknown field `query`"));
    for _ in 0..5_u8 {
        let question = json!({"question": "Which?", "suggestions": ["Both"]});
        client.ask(&question).unwrap();
    }
    let refused = client.ask(&json!({"question": "One more?"}));
    assert!(refused.unwrap_err().contains("at most 5 questions"));
    client.end();
}

#[tokio::test]
async fn only_a_plan_and_a_build_get_the_tool() {
    let world = World::new("who_asks").await;
    let whole = world.assignment();
    for (job, may_ask) in [
        (Job::Plan, true),
        (Job::Build, true),
        (Job::WriteChecks, false),
        (Job::Review, false),
    ] {
        world.clear();
        world.assign(|assignment| {
            assignment.clone_from(&whole);
            assignment.job = job;
            if job == Job::WriteChecks {
                assignment.checks = assignment.code.pop();
            } else if job == Job::Review {
                assignment.change.clone_from(&assignment.code);
            }
        });
        assert_eq!(tools_of(&world).await.is_some(), may_ask, "{job:?}");
    }
}
