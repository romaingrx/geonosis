//! How a person makes the GitHub App, with the real program and a browser that follows no link.

use std::{
    fs,
    os::unix::fs::PermissionsExt as _,
    path::{Path, PathBuf},
    process::Stdio,
};

use kernel::repos::Repo;
use reqwest::{Client, Response, StatusCode, header::LOCATION, redirect::Policy};
use serde_json::{Value, json};
use server::github::{GitHub, GitHubError};
use tokio::{
    io::{AsyncBufReadExt as _, AsyncReadExt as _, BufReader},
    join,
    process::{Child, ChildStdout, Command},
};
use uuid::Uuid;

use crate::{
    git_host::{CLIENT_ID, CLIENT_SECRET, CODE, CONVERSION, GitHost, Trouble},
    github::{self, KEY},
};

fn repo() -> Repo {
    Repo::parse("ada/poggle").unwrap()
}

/// The folder of the settings. It goes with the test.
struct Settings(PathBuf);

impl Settings {
    fn new() -> Self {
        let folder = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("app-{}", Uuid::new_v4()));
        fs::create_dir(&folder).unwrap();
        Self(folder)
    }

    fn settings(&self) -> PathBuf {
        self.0.join("loop.env")
    }

    fn key(&self) -> PathBuf {
        self.0.join("github.pem")
    }

    fn client_secret(&self) -> PathBuf {
        self.0.join("github.secret")
    }

    fn command(&self, api: &str, port: &str) -> Command {
        let mut command = Command::new(env!("CARGO_BIN_EXE_geonosis"));
        command
            .args(["create-app", "geonosis-ada", "--port", port])
            .arg("--settings")
            .arg(self.settings())
            .arg("--key")
            .arg(self.key())
            .arg("--client-secret")
            .arg(self.client_secret())
            .env("GEONOSIS_GITHUB_API", api)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        command
    }
}

impl Drop for Settings {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.0));
    }
}

struct Started {
    program: Child,
    output: BufReader<ChildStdout>,
    /// The address that it printed.
    page: String,
    browser: Client,
}

impl Started {
    async fn new(settings: &Settings, api: &str) -> Self {
        let mut program = settings.command(api, "0").spawn().unwrap();
        let mut output = BufReader::new(program.stdout.take().unwrap());
        let mut line = String::new();
        output.read_line(&mut line).await.unwrap();
        let page = line.trim_end().strip_prefix("Open ").unwrap().to_owned();
        let browser = Client::builder().redirect(Policy::none()).build().unwrap();
        Self {
            program,
            output,
            page,
            browser,
        }
    }

    async fn get(&self, address: &str) -> Response {
        self.browser.get(address).send().await.unwrap()
    }

    /// The manifest that the page sends, and the `state` that GitHub gives back.
    async fn manifest(&self) -> (Value, String) {
        let html = self.get(&self.page).await.text().await.unwrap();
        let between = |start: &str, end: &str| {
            let (_, rest) = html.split_once(start).unwrap();
            rest.split_once(end).unwrap().0.to_owned()
        };
        let state = between("https://github.com/settings/apps/new?state=", "\"");
        let manifest = between("name=\"manifest\" value='", "'");
        (serde_json::from_str(&manifest).unwrap(), state)
    }

    /// Where GitHub sends the browser.
    async fn way_back(&self, code: &str, state: &str) -> String {
        let (manifest, _) = self.manifest().await;
        let back = manifest.pointer("/redirect_url").unwrap().as_str().unwrap();
        format!("{back}?code={code}&state={state}")
    }

    async fn come_back(&self, code: &str, state: &str) -> Response {
        self.get(&self.way_back(code, state).await).await
    }

    /// The rest of the output, and the errors.
    async fn end(mut self) -> (bool, String, String) {
        let (mut output, mut errors) = (String::new(), String::new());
        self.output.read_to_string(&mut output).await.unwrap();
        let mut stderr = self.program.stderr.take().unwrap();
        stderr.read_to_string(&mut errors).await.unwrap();
        let status = self.program.wait().await.unwrap();
        (status.success(), output, errors)
    }
}

async fn host() -> GitHost {
    GitHost::new(&[&repo()], &KEY).await
}

#[tokio::test]
async fn a_person_makes_the_app_and_gets_the_link_to_install_it() {
    let (host, settings) = (host().await, Settings::new());
    // Without an end of its line.
    fs::write(settings.settings(), "GEONOSIS_RUN_LIMIT=1").unwrap();
    let started = Started::new(&settings, &host.address).await;
    let (manifest, state) = started.manifest().await;
    assert_eq!(manifest["name"], "geonosis-ada");
    assert_eq!(manifest["public"], false);
    let ways_back =
        [5173, 4000].map(|port| format!("http://127.0.0.1:{port}/api/session/github/callback"));
    assert_eq!(manifest["callback_urls"], json!(ways_back));

    let answer = started.come_back(CODE, &state).await;
    let install = "https://github.com/apps/another-name/installations/new";
    assert_eq!(answer.headers()[LOCATION], install);
    let answer = answer.text().await.unwrap();
    let (succeeded, output, errors) = started.end().await;
    assert!(succeeded, "{errors}");
    assert!(output.ends_with(&format!(": {install}\n")), "{output}");

    assert_eq!(fs::read_to_string(settings.key()).unwrap(), *KEY);
    let secret = fs::read_to_string(settings.client_secret()).unwrap();
    assert_eq!(secret, CLIENT_SECRET);
    for file in [settings.key(), settings.client_secret()] {
        let mode = fs::metadata(file).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    let saved = fs::read_to_string(settings.settings()).unwrap();
    let lines: Vec<_> = saved.lines().filter(|line| !line.is_empty()).collect();
    assert_eq!(lines, ["GEONOSIS_RUN_LIMIT=1", "GEONOSIS_GITHUB_APP=4242"]);

    let part = KEY.lines().nth(1).unwrap();
    for text in [output, errors, answer] {
        assert!(!text.contains(part) && !text.contains("secret"), "{text}");
    }
}

#[tokio::test]
async fn a_code_of_somebody_else_saves_nothing() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let origin = started.page.rsplit_once('/').unwrap().0;
    let page = started.get(&format!("{origin}/guess")).await;
    assert_eq!(page.status(), StatusCode::NOT_FOUND);
    let answer = started.come_back(CODE, "guess").await;
    assert_eq!(answer.status(), StatusCode::NOT_FOUND);
    assert_eq!(host.calls(), 0);
    assert!(!settings.settings().exists());
    assert_eq!(fs::read(settings.key()).unwrap(), b"");
}

#[tokio::test]
async fn a_person_can_try_again_when_github_does_not_take_the_code() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let (_, state) = started.manifest().await;
    let refusal = started.come_back("old", &state).await;
    assert_eq!(refusal.status(), StatusCode::BAD_GATEWAY);
    assert!(!settings.settings().exists());
    let answer = started.come_back(CODE, &state).await;
    assert_eq!(answer.status(), StatusCode::SEE_OTHER);
    assert!(started.end().await.0);
}

#[tokio::test]
async fn the_key_is_saved_when_the_browser_leaves_early() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let (_, state) = started.manifest().await;
    let back = started.way_back(CODE, &state).await;
    let request = started.browser.get(back).timeout(CONVERSION / 2);
    assert!(request.send().await.unwrap_err().is_timeout());
    let (succeeded, _, errors) = started.end().await;
    assert!(succeeded, "{errors}");
    assert_eq!(fs::read_to_string(settings.key()).unwrap(), *KEY);
}

#[tokio::test]
async fn a_browser_that_asks_twice_makes_one_app() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let (_, state) = started.manifest().await;
    let back = started.way_back(CODE, &state).await;
    let (one, two) = join!(started.get(&back), started.get(&back));
    let mut answers = [one.status(), two.status()];
    answers.sort();
    assert_eq!(answers, [StatusCode::SEE_OTHER, StatusCode::GONE]);
    assert!(started.end().await.0);
    assert_eq!(fs::read_to_string(settings.key()).unwrap(), *KEY);
}

#[tokio::test]
async fn a_second_start_leaves_the_key_of_the_first() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let port = started.page.rsplit(['/', ':']).nth(1).unwrap();
    let second = settings.command(&host.address, port).output().await;
    let error = String::from_utf8(second.unwrap().stderr).unwrap();
    let expected = format!("cannot show the page on port {port}: ");
    assert!(error.starts_with(&expected), "{error}");

    let (_, state) = started.manifest().await;
    started.come_back(CODE, &state).await;
    assert!(started.end().await.0);
    assert_eq!(fs::read_to_string(settings.key()).unwrap(), *KEY);
}

#[tokio::test]
async fn an_app_that_is_set_already_stays() {
    for (file, text) in [
        ("loop.env", "GEONOSIS_GITHUB_APP=1\n"),
        ("github.pem", "a key"),
        ("github.secret", "a secret"),
    ] {
        let settings = Settings::new();
        let path = settings.0.join(file);
        fs::write(&path, text).unwrap();
        let output = settings.command("http://127.0.0.1:1", "0").output().await;
        let output = output.unwrap();
        assert!(!output.status.success());
        assert_eq!(output.stdout, b"");
        let error = String::from_utf8(output.stderr).unwrap();
        let expected = format!("there is an app already: {} ", path.display());
        assert!(error.starts_with(&expected), "{error}");
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
        assert_eq!(fs::read_dir(&settings.0).unwrap().count(), 1);
    }
}

#[tokio::test]
async fn an_app_that_cannot_be_saved_is_named() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let (_, state) = started.manifest().await;
    fs::create_dir(settings.settings()).unwrap();
    let answer = started.come_back(CODE, &state).await;
    assert_eq!(answer.status(), StatusCode::INTERNAL_SERVER_ERROR);
    let (succeeded, _, error) = started.end().await;
    assert!(!succeeded);
    assert!(
        error.starts_with("GitHub made the app 4242, but "),
        "{error}"
    );
    let page = "https://github.com/settings/apps/another-name\n";
    assert!(error.ends_with(page), "{error}");
}

#[tokio::test]
async fn a_name_has_only_what_github_takes() {
    let long = "a".repeat(35);
    for name in ["", "it's", "ada/app", &long] {
        let mut command = Command::new(env!("CARGO_BIN_EXE_geonosis"));
        let output = command.args(["create-app", name]).output().await.unwrap();
        let error = String::from_utf8(output.stderr).unwrap();
        assert!(error.contains("at most 34 letters"), "{error}");
    }
}

/// The manifest says which rights there are, so a new one is in this test from the start.
#[tokio::test]
async fn core_names_each_right_that_the_app_was_made_with_and_does_not_have() {
    let (host, settings) = (host().await, Settings::new());
    let started = Started::new(&settings, &host.address).await;
    let (manifest, _) = started.manifest().await;
    let rights = manifest["default_permissions"].as_object().unwrap();
    assert_eq!(
        json!(rights),
        json!({"checks": "read", "contents": "write", "pull_requests": "write"})
    );
    let without = |name: &str, lower: Option<&str>| {
        let mut granted = rights.clone();
        granted.remove(name);
        granted.extend(lower.map(|access| (name.to_owned(), json!(access))));
        json!(granted)
    };
    for (name, access) in rights {
        let access = access.as_str().unwrap();
        let lower = (access == "write").then_some("read");
        for granted in [without(name, None), without(name, lower)] {
            for (trouble, page) in [
                (
                    Trouble::App(app_of("User", &granted)),
                    "settings/apps/geonosis/permissions",
                ),
                (
                    Trouble::App(app_of("Organization", &granted)),
                    "organizations/ada/settings/apps/geonosis/permissions",
                ),
                (
                    Trouble::Accepted(granted.clone()),
                    "settings/installations/7",
                ),
            ] {
                host.set(trouble);
                let error = connect(&host).await.unwrap_err().to_string();
                let right = format!("`{name}: {access}`");
                let page = format!(" https://github.com/{page}");
                assert!(error.contains(&right) && error.ends_with(&page), "{error}");
            }
        }
    }
    let of_enterprise = json!({"slug": "geonosis", "client_id": CLIENT_ID, "owner": {"slug": "ada"}, "permissions": rights});
    host.set(Trouble::App(of_enterprise));
    connect(&host).await.unwrap();
}

fn app_of(kind: &str, rights: &Value) -> Value {
    let owner = json!({"login": "ada", "type": kind});
    json!({"slug": "geonosis", "client_id": CLIENT_ID, "owner": owner, "permissions": rights})
}

async fn connect(host: &GitHost) -> Result<GitHub, GitHubError> {
    github::connect(host, [repo()].into()).await
}
