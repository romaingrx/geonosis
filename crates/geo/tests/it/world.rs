use std::{
    env, fs,
    future::pending,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    time::Duration,
};

use api::{
    code::{CodePart, CodePiece},
    commits::{CommitHash, RepoCommit},
    decisions::NewQuestion,
    errors::{ErrorBody, ErrorCode},
    messages::{UnreadMessage, UnreadMessages},
    repos::RepoName,
    runs::{Agent, Assignment, ConversationPart, ConversationPiece, HandIn, Job, Kept, Role, Work},
    times::Timestamp,
};
use axum::{
    Json, Router,
    body::{self, Body},
    extract::{Request, State},
    http::{
        HeaderMap, StatusCode,
        header::{AUTHORIZATION, CONTENT_LENGTH, CONTENT_TYPE},
    },
    response::{IntoResponse as _, Response},
};
use geo::{harness::Gateway, token::TokenFile, work::Settings};
use time::OffsetDateTime;
use tokio::{
    io::AsyncWriteExt as _,
    net::TcpListener,
    process, select, spawn,
    sync::Notify,
    time::{sleep, timeout},
};
use uuid::Uuid;

pub(crate) const RUN: Uuid = Uuid::from_u128(7);
const REPO: &str = "ada/poggle";

pub(crate) struct World {
    pub(crate) settings: Settings,
    pub(crate) base: String,
    folder: PathBuf,
    core: Arc<Core>,
}

struct Core {
    repos: PathBuf,
    token: PathBuf,
    said: Mutex<Said>,
    restarts: Notify,
}

struct Said {
    assignment: Assignment,
    outage: usize,
    refusal: Option<String>,
    answers: Vec<StatusCode>,
    calls: Vec<String>,
    handed_in: Vec<HandIn>,
    asked: Vec<NewQuestion>,
    heard: Vec<ConversationPiece>,
    conversation: Conversations,
    messages: Vec<UnreadMessage>,
    /// An older core answers a question for messages at once.
    is_old: bool,
    is_deaf: bool,
    code: Vec<CodePiece>,
    code_parts: usize,
}

/// What core does with each part of the conversation and of the code.
#[derive(Clone, Copy, Default)]
pub(crate) enum Conversations {
    #[default]
    Kept,
    Refused,
    NeverAnswered,
}

impl World {
    pub(crate) async fn new(name: &str) -> Self {
        let folder = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
        if folder.exists() {
            fs::remove_dir_all(&folder).unwrap();
        }
        let remote = folder.join("core").join(REPO);
        let pod = folder.join("pod");
        fs::create_dir_all(&remote).unwrap();
        fs::create_dir_all(&pod).unwrap();
        // The commit of the assignment is not the newest one.
        shell(
            &remote,
            "git init --quiet --bare .
            tree=$(git mktree </dev/null)
            commit() { git -c user.name=Ada -c user.email=ada@example.com commit-tree \"$@\" $tree; }
            first=$(commit -m first)
            git update-ref refs/heads/main $(commit -m second -p $first)",
        );
        let base = shell(&remote, "git rev-parse main~1");

        let token = folder.join("token");
        fs::write(&token, "eyJ.eyJ.first-token\n").unwrap();
        let gateway_token = folder.join("gateway-token");
        fs::write(&gateway_token, "eyJ.eyJ.gateway_token\n").unwrap();

        let core = Arc::new(Core {
            repos: folder.join("core"),
            token: token.clone(),
            said: Mutex::new(Said {
                assignment: build_from(&base),
                outage: 0,
                refusal: None,
                answers: Vec::new(),
                calls: Vec::new(),
                handed_in: Vec::new(),
                asked: Vec::new(),
                heard: Vec::new(),
                conversation: Conversations::default(),
                messages: Vec::new(),
                is_old: false,
                is_deaf: false,
                code: Vec::new(),
                code_parts: 0,
            }),
            restarts: Notify::new(),
        });
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let app = Router::new().fallback(answer).with_state(Arc::clone(&core));
        spawn(async { axum::serve(listener, app).await.unwrap() });

        Self {
            settings: Settings {
                address,
                token: TokenFile::new(token),
                gateway: Gateway {
                    url: "http://gateway".to_owned(),
                    token: TokenFile::new(gateway_token),
                },
                folder: pod,
                program: env!("CARGO_BIN_EXE_geo").into(),
            },
            base,
            folder,
            core,
        }
    }

    /// Gives the first commit of the run what this script commits.
    pub(crate) fn start_from(&self, script: &str) {
        let folder = self.path("start");
        fs::create_dir(&folder).unwrap();
        let commit = shell(
            &folder,
            &format!(
                "git init --quiet . && git pull --quiet {0} main
                git config user.name Ada; git config user.email ada@example.com
                {script}
                git push --quiet {0} HEAD:refs/heads/main
                git rev-parse HEAD",
                self.core.repos.join(REPO).display()
            ),
        );
        self.assign(|assignment| {
            for start in &mut assignment.code {
                start.commit = CommitHash(commit.clone());
            }
        });
    }

    pub(crate) fn assign(&self, change: impl FnOnce(&mut Assignment)) {
        change(&mut self.core.said.lock().unwrap().assignment);
    }

    pub(crate) fn assignment(&self) -> Assignment {
        self.core.said.lock().unwrap().assignment.clone()
    }

    /// For another run in the same pod.
    pub(crate) fn clear(&self) {
        fs::remove_dir_all(&self.settings.folder).unwrap();
        fs::create_dir_all(&self.settings.folder).unwrap();
    }

    /// Core does not answer when the agent read a message.
    pub(crate) fn go_deaf(&self) {
        self.core.said.lock().unwrap().is_deaf = true;
    }

    pub(crate) fn grow_old(&self) {
        self.core.said.lock().unwrap().is_old = true;
    }

    /// Cuts off a call that waits, and answers the next two with an error. People write these
    /// messages in between.
    pub(crate) fn restart_soon(&self, messages: &'static [u128]) {
        let core = Arc::clone(&self.core);
        spawn(async move {
            sleep(Duration::from_millis(500)).await;
            let mut said = core.said.lock().unwrap();
            said.outage = 2;
            said.messages.extend(messages.iter().copied().map(message));
            drop(said);
            core.restarts.notify_waiters();
        });
    }

    pub(crate) fn go_silent_for(&self, calls: usize) {
        self.core.said.lock().unwrap().outage = calls;
    }

    pub(crate) fn refuse_push(&self, reason: &str) {
        self.core.said.lock().unwrap().refusal = Some(reason.to_owned());
    }

    /// The first answers to a result. Core takes the next ones.
    pub(crate) fn answer_results_with(&self, answers: &[StatusCode]) {
        self.core.said.lock().unwrap().answers = answers.to_vec();
    }

    pub(crate) fn path(&self, name: &str) -> PathBuf {
        self.folder.join(name)
    }

    pub(crate) fn calls(&self) -> Vec<String> {
        self.core.said.lock().unwrap().calls.clone()
    }

    pub(crate) fn handed_in(&self) -> Vec<HandIn> {
        self.core.said.lock().unwrap().handed_in.clone()
    }

    pub(crate) fn asked(&self) -> Vec<NewQuestion> {
        self.core.said.lock().unwrap().asked.clone()
    }

    pub(crate) fn heard(&self) -> Vec<ConversationPiece> {
        self.core.said.lock().unwrap().heard.clone()
    }

    pub(crate) fn code(&self) -> Vec<CodePiece> {
        self.core.said.lock().unwrap().code.clone()
    }

    pub(crate) fn code_parts(&self) -> usize {
        self.core.said.lock().unwrap().code_parts
    }

    pub(crate) fn treat_conversations(&self, like: Conversations) {
        self.core.said.lock().unwrap().conversation = like;
    }

    /// A person writes to the agent.
    pub(crate) fn write(&self, number: u128) {
        let mut said = self.core.said.lock().unwrap();
        said.messages.push(message(number));
    }

    /// The messages that core does not know as read.
    pub(crate) fn unread(&self) -> Vec<u128> {
        let messages = &self.core.said.lock().unwrap().messages;
        messages.iter().map(|one| one.id.as_u128()).collect()
    }

    pub(crate) fn branches(&self) -> String {
        shell(
            &self.core.repos.join(REPO),
            "git for-each-ref --format='%(refname) %(objectname)'",
        )
    }
}

pub(crate) fn in_seconds(seconds: i64) -> Timestamp {
    Timestamp(OffsetDateTime::now_utc().saturating_add(time::Duration::seconds(seconds)))
}

fn message(number: u128) -> UnreadMessage {
    UnreadMessage {
        id: Uuid::from_u128(number),
        prompt: format!("Message {number}"),
    }
}

fn build_from(base: &str) -> Assignment {
    Assignment {
        run: RUN,
        job: Job::Build,
        code: vec![RepoCommit {
            repo: RepoName(REPO.to_owned()),
            commit: CommitHash(base.to_owned()),
        }],
        checks: None,
        change: Vec::new(),
        work: Work::Prompt {
            agent: Agent {
                role: Role::Builder,
                harness: "script".to_owned(),
                provider: "anthropic".to_owned(),
                model: "claude-asked".to_owned(),
                effort: None,
            },
            prompt: "Fold constants".to_owned(),
        },
        expires_at: in_seconds(60),
    }
}

pub(crate) fn shell(folder: &Path, script: &str) -> String {
    let output = Command::new("sh")
        .args(["-ec", script])
        .current_dir(folder)
        .output()
        .unwrap();
    assert!(output.status.success(), "{output:?}");
    String::from_utf8(output.stdout).unwrap().trim().to_owned()
}

async fn answer(State(core): State<Arc<Core>>, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    let path = parts.uri.path().to_owned();
    core.said
        .lock()
        .unwrap()
        .calls
        .push(format!("{} {path}", parts.method));
    let body = body::to_bytes(body, usize::MAX).await.unwrap();
    // An outage can also begin after core saved the question.
    if path == "/api/run/question" {
        let asked = serde_json::from_slice(&body).unwrap();
        core.said.lock().unwrap().asked.push(asked);
    }
    if let Some(broken) = outage(&core) {
        return broken;
    }
    if !is_signed_in(&core, &parts.headers) {
        let error = ErrorBody {
            code: ErrorCode::NotAllowed,
            message: "this token is not the one of now".to_owned(),
        };
        return (StatusCode::FORBIDDEN, Json(error)).into_response();
    }
    match path.as_str() {
        "/api/run" => Json(core.said.lock().unwrap().assignment.clone()).into_response(),
        "/api/run/conversation" => {
            let part: ConversationPart = serde_json::from_slice(&body).unwrap();
            let heard = |said: &mut Said| append(&mut said.heard, part.position, part.pieces);
            keep(&core, heard).await
        }
        "/api/run/code" => {
            let part: CodePart = serde_json::from_slice(&body).unwrap();
            let heard = |said: &mut Said| {
                said.code_parts = said.code_parts.saturating_add(1);
                append(&mut said.code, part.position, part.pieces)
            };
            keep(&core, heard).await
        }
        "/api/run/messages" => {
            let waits = parts.uri.query() == Some("wait=true");
            select! {
                items = unread(&core, waits) => Json(UnreadMessages { items }).into_response(),
                () = core.restarts.notified() => StatusCode::BAD_GATEWAY.into_response(),
            }
        }
        "/api/run/result" => {
            let handed_in = serde_json::from_slice(&body).unwrap();
            let mut said = core.said.lock().unwrap();
            said.handed_in.push(handed_in);
            if said.answers.is_empty() {
                return StatusCode::NO_CONTENT.into_response();
            }
            let status = said.answers.remove(0);
            let error = ErrorBody {
                code: ErrorCode::InvalidRequest,
                message: "a part is wrong".to_owned(),
            };
            (status, Json(error)).into_response()
        }
        "/api/run/question" if core.said.lock().unwrap().asked.len() > 5 => {
            let error = ErrorBody {
                code: ErrorCode::InvalidRequest,
                message: "a run can ask at most 5 questions".to_owned(),
            };
            (StatusCode::BAD_REQUEST, Json(error)).into_response()
        }
        "/api/run/question" => StatusCode::NO_CONTENT.into_response(),
        _ if path.ends_with("/read") => {
            let is_deaf = core.said.lock().unwrap().is_deaf;
            if is_deaf {
                return pending().await;
            }
            let messages = &mut core.said.lock().unwrap().messages;
            messages.retain(|message| !path.contains(&message.id.to_string()));
            StatusCode::NO_CONTENT.into_response()
        }
        _ => {
            let query = parts.uri.query().unwrap_or_default();
            let method = parts.method.as_str();
            let refusal = core.said.lock().unwrap().refusal.clone();
            if let Some(reason) = refusal.filter(|_| query.ends_with("git-receive-pack")) {
                let line = format!("ERR {reason}");
                let line = format!("{:04x}{line}0000", line.len().saturating_add(4));
                let kind = "application/x-git-receive-pack-advertisement";
                return ([(CONTENT_TYPE, kind)], line).into_response();
            }
            git(&core.repos, (method, &path, query), &parts.headers, &body).await
        }
    }
}

async fn unread(core: &Core, waits: bool) -> Vec<UnreadMessage> {
    let look = || core.said.lock().unwrap().messages.clone();
    if waits && !core.said.lock().unwrap().is_old {
        let written = async {
            while look().is_empty() {
                sleep(Duration::from_millis(20)).await;
            }
        };
        drop(timeout(Duration::from_secs(25), written).await);
    }
    look()
}

/// A position counts the pieces here. `geo` must not care.
fn append<P>(heard: &mut Vec<P>, position: u64, pieces: Vec<P>) -> u64 {
    let position = usize::try_from(position).unwrap();
    assert!(position <= heard.len(), "there is a gap");
    heard.truncate(position);
    heard.extend(pieces);
    heard.len().try_into().unwrap()
}

async fn keep(core: &Core, heard: impl FnOnce(&mut Said) -> u64) -> Response {
    let like = core.said.lock().unwrap().conversation;
    match like {
        Conversations::Kept => {
            let next = heard(&mut core.said.lock().unwrap());
            Json(Kept { next }).into_response()
        }
        Conversations::Refused => {
            let error = ErrorBody {
                code: ErrorCode::ConversationFull,
                message: "the disk is full".to_owned(),
            };
            (StatusCode::CONFLICT, Json(error)).into_response()
        }
        Conversations::NeverAnswered => {
            forever().await;
            StatusCode::OK.into_response()
        }
    }
}

/// The last answer of an outage breaks off in the middle.
fn outage(core: &Core) -> Option<Response> {
    let mut said = core.said.lock().unwrap();
    let left = said.outage.checked_sub(1)?;
    said.outage = left;
    Some(if left == 0 {
        ([(CONTENT_LENGTH, "100")], "{").into_response()
    } else {
        StatusCode::BAD_GATEWAY.into_response()
    })
}

fn is_signed_in(core: &Core, headers: &HeaderMap) -> bool {
    let token = fs::read_to_string(&core.token).unwrap();
    headers
        .get(AUTHORIZATION)
        .is_some_and(|sent| *sent == format!("Bearer {}", token.trim()))
}

async fn git(
    repos: &Path,
    (method, path, query): (&str, &str, &str),
    headers: &HeaderMap,
    body: &[u8],
) -> Response {
    let header = |name: &str| {
        headers
            .get(name)
            .map_or("", |value| value.to_str().unwrap())
    };
    let mut server = process::Command::new("git")
        .arg("http-backend")
        .env("GIT_PROJECT_ROOT", repos)
        .env("GIT_HTTP_EXPORT_ALL", "1")
        .env("REMOTE_USER", "run")
        .env("REQUEST_METHOD", method)
        .env("PATH_INFO", path.strip_prefix("/api/git").unwrap())
        .env("QUERY_STRING", query)
        .env("CONTENT_TYPE", header("content-type"))
        .env("HTTP_CONTENT_ENCODING", header("content-encoding"))
        .env("GIT_PROTOCOL", header("git-protocol"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    server.stdin.take().unwrap().write_all(body).await.unwrap();
    let output = server.wait_with_output().await.unwrap().stdout;
    let end = output
        .windows(4)
        .position(|four| four == b"\r\n\r\n")
        .unwrap();
    let (head, rest) = output.split_at(end);
    let mut response = Response::builder();
    for line in str::from_utf8(head).unwrap().lines() {
        let (name, value) = line.split_once(": ").unwrap();
        response = if name == "Status" {
            response.status(value.split(' ').next().unwrap())
        } else {
            response.header(name, value)
        };
    }
    let content = rest.strip_prefix(b"\r\n\r\n").unwrap().to_vec();
    response.body(Body::from(content)).unwrap()
}

pub(crate) async fn forever() {
    sleep(Duration::from_hours(1)).await;
}
