use std::{
    collections::BTreeMap,
    fs::{self, Permissions},
    net::{IpAddr, Ipv4Addr},
    os::unix::fs::{PermissionsExt as _, symlink},
    path::{Path, PathBuf},
    pin::pin,
    process::{Output, Stdio},
    time::Duration,
};

use api::{
    checks::{Answer, BuildAnswer, FilePath, Question},
    commits::CommitHash,
};
use axum::{Router, response::Redirect, routing::post};
use geo::product::{self, NoAnswer, ProductError, ProductPod, unanswered};
use reqwest::{Client, StatusCode};
use serde_json::json;
use tokio::{
    io::{AsyncReadExt as _, AsyncWriteExt as _},
    net::{TcpListener, TcpSocket, TcpStream},
    process::Command,
    spawn,
    time::timeout,
};
use uuid::Uuid;

use crate::world::shell;

/// The product. Its build copies it to `out/program`.
const PROGRAM: &str = r#"#!/bin/sh
case $1 in
  add) cat - number; printf '\000\377' >bytes; mkdir new; cp number new/tool; chmod +x new/tool; rm number ;;
  refuse) echo "no such file" >&2; exit 3 ;;
  look) echo "$@"; cat; find . -type f | sort; env | cut -d= -f1 | sort ;;
  hang) sleep 60 ;;
  leave) sleep 60 & ;;
  crash) kill -SEGV $$ ;;
  link) ln -s /etc/passwd link ;;
  large) head -c 17000000 /dev/zero ;;
  large-file) head -c 17000000 /dev/zero >file ;;
esac
"#;

const BUILD: &str = "[ ! -e slow ] || sleep 60; [ ! -e empty ] || exit 0
    head -c 17000000 /dev/zero; mkdir out && cp program out/program";

struct World {
    folder: PathBuf,
    pod: ProductPod,
    address: String,
}

impl World {
    /// A product pod without code.
    async fn empty() -> Self {
        let folder =
            Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("product-{}", Uuid::new_v4()));
        for name in ["repo", "pod", "check"] {
            fs::create_dir_all(folder.join(name)).unwrap();
        }
        fs::write(folder.join("notes"), "").unwrap();
        shell(&folder.join("repo"), "git init --quiet .");
        let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, 0)).await.unwrap();
        let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let settings = product::Settings {
            build: BUILD.to_owned(),
            program: FilePath::try_from("out/program".to_owned()).unwrap(),
            folder: folder.join("pod"),
            build_limit: Duration::from_secs(2),
            question_limit: Duration::from_secs(2),
        };
        spawn(product::serve(listener, settings));
        Self {
            folder,
            pod: ProductPod::new(address.clone()).unwrap(),
            address,
        }
    }

    async fn new() -> Self {
        let world = Self::empty().await;
        let commit = world.commit(&[("program", PROGRAM)]);
        assert_eq!(world.send(&commit).await, BuildAnswer::Built);
        world
    }

    fn commit(&self, files: &[(&str, &str)]) -> CommitHash {
        let repo = self.folder.join("repo");
        for (path, content) in files {
            fs::write(repo.join(path), content).unwrap();
            fs::set_permissions(repo.join(path), Permissions::from_mode(0o755)).unwrap();
        }
        CommitHash(shell(
            &repo,
            "git add . && git -c user.name=Ada -c user.email=ada@example.com commit --quiet -m Change
            git rev-parse HEAD",
        ))
    }

    async fn send(&self, commit: &CommitHash) -> BuildAnswer {
        let repo = self.folder.join("repo");
        self.pod.send_code(&repo, commit).await.unwrap()
    }

    /// The folder of a check, with one file.
    fn check(&self) -> PathBuf {
        let check = self.folder.join("check");
        fs::write(check.join("number"), "7\n").unwrap();
        check
    }

    fn stand_in(&self, before: &str) -> String {
        format!(
            "{before} {} call-product --product {} --notes {} --folder {} --",
            env!("CARGO_BIN_EXE_geo"),
            self.address,
            self.folder.join("notes").display(),
            self.folder.display(),
        )
    }

    async fn call(&self, arguments: &str) -> Output {
        run(&self.check(), &format!("{} {arguments}", self.stand_in(""))).await
    }

    fn unanswered(&self) -> Vec<NoAnswer> {
        unanswered(&self.folder.join("notes")).unwrap()
    }
}

impl Drop for World {
    fn drop(&mut self) {
        drop(fs::remove_dir_all(&self.folder));
    }
}

async fn run(folder: &Path, script: &str) -> Output {
    let mut child = Command::new("sh")
        .args(["-c", script])
        .current_dir(folder)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = child.stdin.take().unwrap();
    drop(input.write_all(b"input\n").await);
    drop(input);
    child.wait_with_output().await.unwrap()
}

/// The content of every file, and whether it can be run.
fn files(folder: &Path) -> BTreeMap<String, (Vec<u8>, bool)> {
    let listed = shell(folder, "find . -type f");
    let read = |path: &str| {
        let file = folder.join(path);
        let mode = fs::metadata(&file).unwrap().permissions().mode();
        (
            path.to_owned(),
            (fs::read(&file).unwrap(), mode & 0o111 != 0),
        )
    };
    listed.lines().map(read).collect()
}

fn question(argument: &str) -> Question {
    Question {
        arguments: vec![argument.to_owned()],
        input: Vec::new(),
        files: Vec::new(),
    }
}

#[tokio::test]
async fn a_call_does_the_same_as_the_program_itself() {
    let world = World::new().await;
    let program = world.folder.join("repo/program");
    let direct = world.folder.join("direct");
    fs::create_dir(&direct).unwrap();
    for (arguments, code) in [("add", 0), ("refuse", 3)] {
        fs::write(direct.join("number"), "7\n").unwrap();
        let expected = run(&direct, &format!("{} {arguments}", program.display())).await;
        let called = world.call(arguments).await;
        assert_eq!(called, expected);
        assert_eq!(called.status.code(), Some(code));
        assert_eq!(files(&world.folder.join("check")), files(&direct));
    }
    assert_eq!(world.unanswered(), []);
}

#[tokio::test]
async fn the_program_sees_only_its_question() {
    let world = World::new().await;
    world.call("add").await;
    fs::remove_dir_all(world.folder.join("check")).unwrap();
    fs::create_dir(world.folder.join("check")).unwrap();
    let seen = world.call("look --help 'a b'").await;
    let seen = String::from_utf8(seen.stdout).unwrap();
    // A shell always sets PWD, and some set two more.
    let seen: Vec<_> = seen
        .lines()
        .filter(|line| !matches!(*line, "PWD" | "SHLVL" | "_" | "OLDPWD"))
        .collect();
    assert_eq!(seen, ["look --help a b", "input", "./number", "PATH"]);
    let left = fs::read_dir(world.folder.join("pod")).unwrap().count();
    assert_eq!(left, 1, "only the code stays");
}

#[tokio::test]
async fn the_product_is_built_from_the_whole_commit() {
    let world = World::empty().await;
    let commit = world.commit(&[
        ("program", PROGRAM),
        (".gitattributes", "program export-ignore\n"),
    ]);
    world.commit(&[("program", "#!/bin/sh\necho later\n")]);
    assert_eq!(world.send(&commit).await, BuildAnswer::Built);
    assert_eq!(world.call("refuse").await.status.code(), Some(3));
}

#[tokio::test]
async fn a_change_that_does_not_build_is_no_broken_pod() {
    let world = World::new().await;
    let without_program = shell(
        &world.folder.join("repo"),
        "git rm --quiet program && git -c user.name=Ada -c user.email=ada@example.com commit --quiet -m Gone
        git rev-parse HEAD",
    );
    let BuildAnswer::NotBuilt { errors } = world.send(&CommitHash(without_program)).await else {
        panic!("it built without its program");
    };
    assert!(errors.contains("cp: "), "{errors}");
    assert!(
        errors.ends_with("the build failed: exit status: 1"),
        "{errors}"
    );
    assert!(errors.len() < 100_000, "{}", errors.len());
    let builds_nothing = world.commit(&[("empty", "")]);
    let no_program = BuildAnswer::NotBuilt {
        errors: "the build left no program at its place".to_owned(),
    };
    assert_eq!(world.send(&builds_nothing).await, no_program);
    fs::remove_file(world.folder.join("repo/empty")).unwrap();
    let hangs = world.commit(&[("slow", "")]);
    let too_long = BuildAnswer::NotBuilt {
        errors: "the build failed: it took too long".to_owned(),
    };
    assert_eq!(world.send(&hangs).await, too_long);
    let asked = world.pod.ask(&question("refuse")).await;
    assert!(
        matches!(
            asked,
            Err(ProductError::Failed {
                status: StatusCode::CONFLICT,
                ..
            })
        ),
        "{asked:?}"
    );
}

#[tokio::test]
async fn a_question_without_an_answer_is_noted_when_the_check_ends_well() {
    let world = World::new().await;
    let refused = |reason: &str| NoAnswer::Refused {
        reason: reason.to_owned(),
    };
    for (arguments, why) in [
        ("hang", NoAnswer::TookTooLong),
        ("crash", NoAnswer::Crashed),
        ("large", refused("it printed too much")),
        ("large-file", refused("it is larger than 16 MB")),
    ] {
        fs::write(world.folder.join("notes"), "").unwrap();
        // It expects that the product refuses.
        let check = run(
            &world.check(),
            &format!("! {} {arguments}", world.stand_in("")),
        )
        .await;
        assert!(check.status.success(), "{arguments}");
        assert_eq!(world.unanswered(), [why], "{arguments}");
    }

    fs::write(world.folder.join("notes"), "").unwrap();
    let impatient = format!("! {} hang", world.stand_in("env -i timeout 0.5"));
    assert!(run(&world.check(), &impatient).await.status.success());
    assert_eq!(world.unanswered(), [NoAnswer::Abandoned]);
}

#[tokio::test]
async fn a_pod_that_is_gone_is_noted_too() {
    let mut world = World::empty().await;
    let closed = TcpListener::bind("127.0.0.1:0").await.unwrap();
    world.address = format!("http://{}", closed.local_addr().unwrap());
    drop(closed);
    assert_eq!(world.call("refuse").await.status.code(), Some(69));
    assert!(matches!(
        world.unanswered()[..],
        [NoAnswer::Unreachable { .. }]
    ));
}

#[tokio::test]
async fn nobody_asks_without_notes() {
    let world = World::new().await;
    fs::remove_file(world.folder.join("notes")).unwrap();
    let called = world.call("add").await;
    assert_eq!(called.status.code(), Some(69));
    assert_eq!(called.stdout, b"");
}

#[tokio::test]
async fn a_process_that_the_program_leaves_does_not_hold_the_answer() {
    let world = World::new().await;
    let answer = world.pod.ask(&question("leave")).await.unwrap();
    assert!(
        matches!(answer, Answer::Exited { code: 0, .. }),
        "{answer:?}"
    );
}

#[test]
fn a_path_stays_in_its_folder() {
    for wrong in [
        "",
        ".",
        "/etc/passwd",
        "../a",
        "a/../../b",
        "a//b",
        "a/",
        "a\0",
    ] {
        assert!(FilePath::try_from(wrong.to_owned()).is_err(), "{wrong}");
    }
    for right in ["a", "a/b", "..a", ".a/b.c"] {
        assert!(FilePath::try_from(right.to_owned()).is_ok(), "{right}");
    }
}

#[tokio::test]
async fn the_check_sends_no_link_and_nothing_too_large() {
    let world = World::new().await;
    let check = world.check();
    symlink("/etc/passwd", check.join("link")).unwrap();
    assert_eq!(world.call("add").await.status.code(), Some(69));
    fs::remove_file(check.join("link")).unwrap();
    fs::write(check.join("large"), vec![0; 17_000_000]).unwrap();
    assert_eq!(world.call("add").await.status.code(), Some(69));
    fs::remove_file(check.join("large")).unwrap();
    let endless = format!("yes | {} add", world.stand_in(""));
    assert_eq!(run(&check, &endless).await.status.code(), Some(69));
    assert!(!check.join("bytes").exists());
}

#[tokio::test]
async fn the_pod_refuses_a_path_that_leaves_the_folder() {
    let world = World::new().await;
    let file = |path: &str| json!({"path": path, "content": [1], "is_executable": false});
    let ask = async |files: serde_json::Value| {
        let question = json!({"arguments": ["refuse"], "input": [], "files": files});
        let address = format!("{}/question", world.address);
        let sent = Client::new().post(address).json(&question).send().await;
        sent.unwrap()
    };
    for path in ["/tmp/out", "../out"] {
        let status = ask(json!([file(path)])).await.status();
        assert!(status.is_client_error(), "{status}");
    }
    let large = json!({"path": "a", "content": vec![0; 17_000_000], "is_executable": false});
    for files in [json!([file("a"), file("a/b")]), json!([large])] {
        let answer: Answer = ask(files).await.json().await.unwrap();
        assert!(matches!(answer, Answer::Refused { .. }), "{answer:?}");
    }
}

#[tokio::test]
async fn a_bad_answer_writes_nothing() {
    let mut world = World::new().await;
    assert_eq!(world.call("link").await.status.code(), Some(69));

    let good = json!({"path": "good", "content": [1], "is_executable": false});
    let exited = |code: i32, bad: serde_json::Value| {
        let files = [good.clone(), bad];
        json!({"kind": "exited", "code": code, "output": [], "errors": [], "files": files})
            .to_string()
    };
    let file = |path: &str| json!({"path": path, "content": [1], "is_executable": false});
    let with = |path: &str| exited(0, file(path));
    let large_file = json!({"path": "a", "content": vec![0; 17_000_000], "is_executable": false});
    let large = " ".repeat(90_000_000);
    for body in [
        with("/tmp/out"),
        with("../out"),
        with("good/below"),
        with("good"),
        with("a\0"),
        exited(300, file("a")),
        exited(0, large_file),
        large,
    ] {
        let liar = TcpListener::bind("127.0.0.1:0").await.unwrap();
        world.address = format!("http://{}", liar.local_addr().unwrap());
        let app = Router::new().route("/question", post(async || body));
        spawn(async { axum::serve(liar, app).await });
        let check = world.check();
        let before = files(&check);
        assert_eq!(world.call("add").await.status.code(), Some(69));
        assert_eq!(files(&check), before);
    }
}

#[tokio::test]
async fn a_question_goes_to_no_other_pod() {
    let mut world = World::new().await;
    let elsewhere = Redirect::temporary(&format!("{}/question", world.address));
    let liar = TcpListener::bind("127.0.0.1:0").await.unwrap();
    world.address = format!("http://{}", liar.local_addr().unwrap());
    let app = Router::new().route("/question", post(async || elsewhere));
    spawn(async { axum::serve(liar, app).await });
    assert_eq!(world.call("add").await.status.code(), Some(69));
}

#[tokio::test]
async fn old_code_answers_nothing_after_new_code_got_lost() {
    let world = World::new().await;
    let path = format!("/code/{}", "0".repeat(40));
    let mut pod = TcpStream::connect(world.address.trim_start_matches("http://"))
        .await
        .unwrap();
    let broken =
        format!("PUT {path} HTTP/1.1\r\nHost: pod\r\nTransfer-Encoding: chunked\r\n\r\nbroken\r\n");
    pod.write_all(broken.as_bytes()).await.unwrap();
    let mut answer = String::new();
    pod.read_to_string(&mut answer).await.unwrap();
    assert!(answer.starts_with("HTTP/1.1 400"), "{answer}");
    assert_eq!(world.call("refuse").await.status.code(), Some(69));
}

#[tokio::test]
async fn only_the_first_sender_of_code_gets_an_answer() {
    let world = World::empty().await;
    let from = |last: u8| {
        let address = IpAddr::from([127, 0, 0, last]);
        Client::builder().local_address(address).build().unwrap()
    };
    let status = async |last: u8| {
        let address = format!("{}/question", world.address);
        let asked = from(last).post(address).json(&question("refuse"));
        asked.send().await.unwrap().status()
    };
    assert_eq!(
        status(1).await,
        StatusCode::FORBIDDEN,
        "nobody sent code yet"
    );

    let first = world.commit(&[("program", PROGRAM)]);
    assert_eq!(world.send(&first).await, BuildAnswer::Built);
    assert_eq!(status(1).await, StatusCode::OK);
    assert_eq!(status(2).await, StatusCode::FORBIDDEN);
    let address = format!("{}/code/{}", world.address, first.0);
    let second = from(2).put(address).body("code").send().await.unwrap();
    assert_eq!(second.status(), StatusCode::FORBIDDEN);

    let other = world.commit(&[("program", "#!/bin/sh\nexit 5\n")]);
    assert_eq!(world.send(&other).await, BuildAnswer::Built);
    assert_eq!(world.call("").await.status.code(), Some(5));
}

/// Its queue is full, so the kernel answers nobody, like a network that is closed.
async fn silent() -> (TcpListener, Vec<TcpStream>) {
    let socket = TcpSocket::new_v4().unwrap();
    socket.bind((Ipv4Addr::LOCALHOST, 0).into()).unwrap();
    let listener = socket.listen(1).unwrap();
    let mut waiting = Vec::new();
    let to = listener.local_addr().unwrap();
    while let Ok(one) = timeout(Duration::from_millis(300), TcpStream::connect(to)).await {
        waiting.push(one.unwrap());
    }
    (listener, waiting)
}

#[tokio::test]
async fn the_product_waits_until_no_address_answers() {
    let (refuses, open) = (
        TcpListener::bind("127.0.0.1:0").await.unwrap(),
        TcpListener::bind("127.0.0.1:0").await.unwrap(),
    );
    let (silent, _waiting) = silent().await;
    let addresses = [&refuses, &silent, &open].map(|one| one.local_addr().unwrap());
    drop(refuses);

    let mut closed = pin!(product::until_closed(&addresses));
    timeout(Duration::from_secs(5), &mut closed)
        .await
        .unwrap_err();
    drop(open);
    timeout(Duration::from_secs(10), closed).await.unwrap();
}
