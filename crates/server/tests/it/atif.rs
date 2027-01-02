//! What core makes of the words of agents in ATIF, and who can read it. The recordings are real
//! sessions, see `infra/machine/gateway/tests/record.py`. The official tool reads the expected
//! files in CI.

use std::{
    collections::BTreeSet,
    fs,
    io::Write as _,
    path::{Path, PathBuf},
    slice,
    time::{Duration, Instant},
};

use api::{
    atif::{AtifChange, AtifContent, AtifPage, AtifRecord},
    errors::{ErrorBody, ErrorCode},
    runs::{ConversationPage, ConversationPiece, KeptPiece},
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use kernel::{ids::RunId, steps::Step};
use serde_json::{Value, json};
use server::{
    authentication::SignIn,
    conversations::{Conversations, Limits},
    github::GitHub,
    signals::Signals,
};
use sqlx::{PgPool, types::Uuid};
use tokio::time::sleep;

use crate::{
    client::{ada, enroll, get, get_as, send},
    conversations::{self, conversations, file_of, is_build, is_hidden, text},
    work::Work,
};

const OURS: &str = "https://github.com/romaingrx/geonosis";

fn recordings() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/it/recordings")
}

fn recording(name: &str) -> Vec<ConversationPiece> {
    let text = fs::read_to_string(recordings().join(format!("{name}.jsonl"))).unwrap();
    text.lines()
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

fn names() -> Vec<String> {
    let files = fs::read_dir(recordings()).unwrap();
    let names = files.map(|file| file.unwrap().file_name().into_string().unwrap());
    let mut names: Vec<_> = names
        .filter(|name| !name.ends_with(".atif-e.jsonl"))
        .map(|name| name.trim_end_matches(".jsonl").to_owned())
        .collect();
    names.sort();
    names
}

pub(crate) fn path_of(run: RunId) -> String {
    format!("/api/runs/{}/atif", Uuid::from_u128(run.get()))
}

fn atif_of(run: RunId) -> PathBuf {
    file_of(run).with_extension("atif-e.jsonl")
}

fn to_lines(records: &[AtifRecord]) -> String {
    let line = |record| format!("{}\n", serde_json::to_string(record).unwrap());
    records.iter().map(line).collect()
}

/// The file, when no core of this test works on it.
fn alone(run: RunId) -> fs::File {
    let file = fs::File::options().write(true).open(atif_of(run)).unwrap();
    file.lock().unwrap();
    file
}

/// What a record that is no event holds.
fn untranslated(records: &[AtifRecord], kind: &str) -> Vec<Value> {
    let data = records.iter().filter_map(|record| match record {
        AtifRecord::Extra { extension, .. } => Some(json!(extension.data)),
        AtifRecord::Meta { .. } | AtifRecord::Event { .. } => None,
    });
    data.filter(|data| data["kind"] == kind).collect()
}

fn event_ids(records: &[AtifRecord]) -> Vec<String> {
    let ids = records.iter().filter_map(|record| match record {
        AtifRecord::Event { event, .. } => Some(event.event_id.clone()),
        AtifRecord::Meta { .. } | AtifRecord::Extra { .. } => None,
    });
    ids.collect()
}

fn output_of(records: &[AtifRecord], action_id: &str) -> String {
    let mut output = String::new();
    for record in records {
        if let AtifRecord::Event { event, .. } = record
            && let AtifChange::Action(action) = &event.change
            && action.action_id == action_id
        {
            output.extend(action.output.iter().map(|part| match part {
                AtifContent::Text(text) => text.as_str(),
                AtifContent::Reasoning(_)
                | AtifContent::Data(_)
                | AtifContent::Source(_)
                | AtifContent::ActionId(_) => "",
            }));
        }
    }
    output
}

/// A line that no version of Claude Code writes today.
fn strange(number: usize) -> String {
    match number % 5 {
        0 => format!("{{\"type\":\"new-{number}\",\"x\":{number}}}"),
        1 => format!("{{\"type\":\"user\",\"uuid\":\"{number}\"}}"),
        2 => format!("no json {number}"),
        3 => format!("{{\"type\":\"assistant\",\"message\":[{number}]}}"),
        _ => format!("[{number}]"),
    }
}

fn is_lines(file: &str) -> bool {
    Path::new(file)
        .extension()
        .is_some_and(|end| end == "jsonl")
}

/// `geo` cuts a long line.
fn cut(piece: &ConversationPiece) -> Vec<ConversationPiece> {
    let [place, ..] = random();
    match piece {
        ConversationPiece::Text { file, text: words } if is_lines(file.as_str()) => {
            let (start, end) = words.split_at(words.floor_char_boundary(place));
            vec![text(file.as_str(), start), text(file.as_str(), end)]
        }
        ConversationPiece::Text { .. } | ConversationPiece::End => vec![piece.clone()],
    }
}

fn random() -> [usize; 16] {
    Uuid::new_v4().into_bytes().map(usize::from)
}

impl Work {
    async fn say_all(&self, run: RunId, pieces: &[ConversationPiece]) {
        let mut position = 0;
        for part in pieces.chunks(9) {
            position = self.say(run, position, part).await;
        }
    }

    async fn page(&self, run: RunId, query: &str) -> AtifPage {
        let path = format!("{}?{query}", path_of(run));
        let (status, page) = get(&self.pool, &path).await;
        assert_eq!(status, StatusCode::OK);
        page
    }

    /// As [`Self::page`], from a core that goes on where it was.
    async fn page_of(&self, core: Conversations, run: RunId) -> AtifPage {
        let person = ada(&self.pool).await;
        let app = server::people_app(
            self.pool.clone(),
            SignIn::Off(person),
            GitHub::default(),
            core,
            Signals::default(),
        );
        let ask = Request::get(path_of(run)).body(Body::empty()).unwrap();
        let (status, page) = send(app, ask).await;
        assert_eq!(status, StatusCode::OK);
        page
    }

    async fn translated(&self, run: RunId) -> Vec<AtifRecord> {
        let mut records = Vec::new();
        let mut query = "limit=50".to_owned();
        loop {
            let page = self.page(run, &query).await;
            assert!(page.is_current);
            if page.items.is_empty() {
                return records;
            }
            records.extend(page.items);
            query = format!("limit=50&cursor={}", page.next);
        }
    }

    async fn refused_for(&self, path: &str) -> (StatusCode, ErrorCode) {
        let (status, error): (_, ErrorBody) = get(&self.pool, path).await;
        (status, error.code)
    }

    /// As a start of core after it lost both files.
    fn forget(run: RunId) {
        let _file = alone(run);
        fs::remove_file(file_of(run)).unwrap();
        fs::remove_file(atif_of(run)).unwrap();
    }
}

/// After a change that is meant, copy the files that this test writes.
#[sqlx::test]
async fn each_recording_becomes_the_atif_beside_it(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let made = Path::new(env!("CARGO_TARGET_TMPDIR")).join("recordings");
    fs::create_dir_all(&made).unwrap();
    let mut different = Vec::new();
    for name in names() {
        work.say_all(run, &recording(&name)).await;
        let atif = to_lines(&work.translated(run).await);
        assert_eq!(fs::read_to_string(atif_of(run)).unwrap(), atif);
        let file = format!("{name}.atif-e.jsonl");
        if fs::read_to_string(recordings().join(&file)).ok() != Some(atif.clone()) {
            fs::write(made.join(&file), atif).unwrap();
            different.push(file);
        }
        Work::forget(run);
    }
    assert!(different.is_empty(), "{different:?} in {}", made.display());
}

#[sqlx::test]
async fn no_line_disappears(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    for name in names() {
        let mut pieces = Vec::new();
        let mut lines = Vec::new();
        for piece in recording(&name) {
            let ConversationPiece::Text { file, text: words } = &piece else {
                // The last line of a harness that was stopped has no end.
                pieces.push(text("-work/other.jsonl", "half"));
                lines.push("half".to_owned());
                pieces.push(piece);
                continue;
            };
            if !is_lines(file.as_str()) {
                pieces.push(piece);
                continue;
            }
            let mut mixed = Vec::new();
            for (number, line) in words.lines().enumerate() {
                mixed.push(line.to_owned());
                let [odd, ..] = random();
                mixed.extend((odd % 4 == 0).then(|| strange(number)));
            }
            pieces.push(text(file.as_str(), &format!("{}\n", mixed.join("\n"))));
            lines.extend(mixed);
        }
        work.say_all(run, &pieces).await;
        let records = work.translated(run).await;
        let ids = event_ids(&records);
        let unique: BTreeSet<_> = ids.iter().collect();
        assert_eq!(unique.len(), ids.len(), "{name}");
        let mut others = untranslated(&records, "bookkeeping");
        others.extend(untranslated(&records, "unknown"));
        for line in &lines {
            let parsed: Option<Value> = serde_json::from_str(line).ok();
            let is_event = parsed
                .as_ref()
                // A message that an agent read while it worked has its own id.
                .and_then(|parsed| {
                    let read = parsed["attachment"]["source_uuid"].as_str();
                    read.or_else(|| parsed["uuid"].as_str())
                })
                .is_some_and(|uuid| unique.contains(&uuid.to_owned()));
            let is_kept = others.iter().any(|data| {
                data["line"] == json!(parsed)
                    || data["text"].as_str().map(str::trim_end) == Some(line)
            });
            assert!(is_event || is_kept, "{name}: {line}");
        }
        for piece in &pieces {
            if let ConversationPiece::Text { file, text } = piece
                && !is_lines(file.as_str())
                && !file.as_str().contains("/tool-results/")
            {
                let data = json!({"kind": "bookkeeping", "file": file, "text": text});
                assert!(others.contains(&data), "{name}: {}", file.as_str());
            }
        }
        Work::forget(run);
    }
}

#[sqlx::test]
async fn a_large_result_is_there_in_full(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let is_result = |piece: &ConversationPiece| matches!(piece, ConversationPiece::Text { file, .. } if file.as_str().contains("/tool-results/"));
    let mut others = recording("large-result");
    let place = others.iter().position(is_result).unwrap();
    let ConversationPiece::Text { file, .. } = others.remove(place) else {
        panic!("no large result");
    };
    let parts: Vec<_> = (0..24)
        .map(|number| format!("{number}\n").repeat(20_000))
        .collect();
    let whole = parts.concat();
    assert!(whole.len() > 1_000_000);
    let large: Vec<_> = parts.iter().map(|part| text(file.as_str(), part)).collect();
    let action_id = "toolu_11";
    // `geo` can send the file before, around and after the line that names it.
    for before in [0, 5, large.len()] {
        let (early, late) = large.split_at(before);
        let (end, lines) = others.split_last().unwrap();
        let pieces = [early, lines, late, slice::from_ref(end)].concat();
        work.say_all(run, &pieces).await;
        let records = work.translated(run).await;
        assert!(output_of(&records, action_id) == whole, "{before}");
        // More than that does not fit in an answer.
        let first = work.page(run, "limit=100").await.items;
        assert!(first.len() < records.len());
        Work::forget(run);
    }
    // Without the file, what the agent saw stays.
    work.say_all(run, &others).await;
    let seen = output_of(&work.translated(run).await, action_id);
    assert!(seen.starts_with("<persisted-output>"), "{seen}");
}

#[sqlx::test]
async fn words_after_the_start_of_a_large_result_stay(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let end = "</persisted-output>";
    let hook = "A hook says hi";
    let mut pieces = recording("large-result");
    for piece in &mut pieces {
        if let ConversationPiece::Text { text, .. } = piece {
            *text = text.replace(end, &format!("{end}{hook}"));
        }
    }
    work.say_all(run, &pieces).await;
    let whole = output_of(&work.translated(run).await, "toolu_11");
    assert_eq!(whole.matches(hook).count(), 1);
    assert!(!whole.contains(end));
}

#[sqlx::test]
async fn a_stop_of_core_changes_nothing_in_the_file(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    for name in names() {
        let expected =
            fs::read_to_string(recordings().join(format!("{name}.atif-e.jsonl"))).unwrap();
        let pieces: Vec<_> = recording(&name).iter().flat_map(cut).collect();
        let (mut position, mut taken) = (0, 0);
        let mut steps = Vec::new();
        while taken < pieces.len() {
            let [count, ending, lost, more, ..] = random();
            let lost = lost.saturating_mul(more);
            steps.push((count % 30, ending % 3, lost));
            let end = pieces.len().min(taken.saturating_add(count % 30));
            // Each part reaches a core that has just started.
            let next = work.say(run, position, &pieces[taken..end]).await;
            if ending % 3 == 0 {
                work.translated(run).await;
                let text = fs::read_to_string(atif_of(run)).unwrap();
                let first = text.find('\n').unwrap().saturating_add(1);
                let left = text.len().saturating_sub(lost).max(first);
                alone(run).set_len(left.try_into().unwrap()).unwrap();
            }
            // Else the answer got lost, and the part comes again.
            if ending % 3 != 1 {
                (position, taken) = (next, end);
            }
        }
        assert_eq!(
            to_lines(&work.translated(run).await),
            expected,
            "{name}: {steps:?}"
        );
        assert_eq!(fs::read_to_string(atif_of(run)).unwrap(), expected);
        Work::forget(run);
    }
}

#[sqlx::test]
async fn a_file_from_an_older_translator_is_made_again(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    work.say_all(run, &recording("failures")).await;
    let expected = to_lines(&work.translated(run).await);
    let old = expected.replace("\"translator\":2", "\"translator\":1");
    assert_ne!(old, expected);
    // Also when nothing new comes any more.
    work.until_closed().await;
    fs::write(atif_of(run), old).unwrap();
    assert_eq!(to_lines(&work.translated(run).await), expected);
    assert_eq!(fs::read_to_string(atif_of(run)).unwrap(), expected);

    let first = work.page(run, "limit=1").await.next;
    let (version, position) = first.split_once('-').unwrap();
    assert_eq!(version, "2");
    for cursor in [
        format!("1-{position}"),
        position.to_owned(),
        format!("{first}0"),
    ] {
        let path = format!("{}?cursor={cursor}", path_of(run));
        let refused = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
        assert_eq!(work.refused_for(&path).await, refused, "{cursor}");
    }
}

#[sqlx::test]
async fn a_failure_to_translate_costs_nothing_else(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    fs::create_dir(atif_of(run)).unwrap();
    let pieces = recording("failures");
    work.say_all(run, &pieces).await;
    let page = work.page(run, "").await;
    assert!(page.items.is_empty() && !page.is_current);
    let path = conversations::path_of(run);
    let (_, raw): (_, ConversationPage) = get(&work.pool, &path).await;
    assert_eq!(json!(raw.items), json!(pieces));
    // The result of the run counts.
    work.until_closed().await;

    fs::remove_dir(atif_of(run)).unwrap();
    let expected = recordings().join("failures.atif-e.jsonl");
    let expected = fs::read_to_string(expected).unwrap();
    assert_eq!(to_lines(&work.translated(run).await), expected);
}

#[sqlx::test]
async fn a_broken_line_hides_no_other(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    work.say_all(run, &recording("failures")).await;
    let whole = work.translated(run).await;
    let break_line = |path: &Path, number: usize| {
        let text = fs::read_to_string(path).unwrap();
        let lines = text.lines().enumerate().map(|(at, line)| {
            let line = if at == number { "{" } else { line };
            format!("{line}\n")
        });
        fs::write(path, lines.collect::<String>()).unwrap();
    };

    let number = 5;
    break_line(&atif_of(run), number);
    let mut expected = whole.clone();
    let broken = json!({
        "type": "extension",
        "extension": {"namespace": OURS, "data": {"kind": "broken"}},
    });
    expected[number] = serde_json::from_value(broken).unwrap();
    assert_eq!(work.translated(run).await, expected);

    fs::remove_file(atif_of(run)).unwrap();
    break_line(&file_of(run), 1);
    let path = conversations::path_of(run);
    let (_, raw): (_, ConversationPage) = get(&work.pool, &path).await;
    assert_eq!(raw.items[1], KeptPiece::Broken);
    assert!(raw.items.len() > 2 && raw.items.last() == Some(&KeptPiece::End));
    let records = work.translated(run).await;
    assert_eq!(untranslated(&records, "broken").len(), 1);
    assert!(event_ids(&records).len() > 2);
}

async fn until_kept(run: RunId, expected: &str) {
    let start = Instant::now();
    while !fs::read_to_string(atif_of(run)).is_ok_and(|text| text == expected) {
        assert!(start.elapsed() < Duration::from_secs(5));
        sleep(Duration::from_millis(20)).await;
    }
}

#[sqlx::test]
async fn new_lines_are_there_without_a_reader_within_five_seconds(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    for name in names() {
        // Core stays the same, and goes on where it was.
        let core = conversations();
        let pieces = recording(&name);
        let (end, lines) = pieces.split_last().unwrap();
        let mut position = 0;
        for part in lines.chunks(9) {
            position = work.say_to(core.clone(), run, position, part).await;
        }
        let expected =
            fs::read_to_string(recordings().join(format!("{name}.atif-e.jsonl"))).unwrap();
        let (before_end, _) = expected.trim_end().rsplit_once('\n').unwrap();
        until_kept(run, &format!("{before_end}\n")).await;
        work.say_to(core, run, position, slice::from_ref(end)).await;
        until_kept(run, &expected).await;
        Work::forget(run);
    }
}

#[sqlx::test]
async fn what_waited_is_there_when_a_run_breaks_off(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let mut pieces = recording("large-result");
    pieces.retain(|piece| match piece {
        ConversationPiece::Text { file, .. } => is_lines(file.as_str()),
        ConversationPiece::End => false,
    });
    pieces.push(text("-pod/session/tool-results/other.txt", "other"));
    work.say_all(run, &pieces).await;
    assert_eq!(output_of(&work.translated(run).await, "toolu_11"), "");
    work.now = work.now.plus(Duration::from_hours(24));
    work.run_until(|step| matches!(step, Step::End(..))).await;
    let records = work.translated(run).await;
    assert!(output_of(&records, "toolu_11").starts_with("<persisted-output>"));
    let others = untranslated(&records, "bookkeeping");
    assert!(others.iter().any(|data| data["text"] == "other"));
}

#[sqlx::test]
async fn a_message_that_core_cannot_read_is_shown_and_a_note_is_not(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let line = |attachment: Value| {
        let origin = json!({"uuid": "one", "timestamp": "2027-01-01T10:00:00.000Z"});
        let mut line = json!({"type": "attachment", "attachment": attachment});
        let fields = line.as_object_mut().unwrap();
        fields.extend(origin.as_object().unwrap().clone());
        line
    };
    let message = line(json!({"type": "queued_command", "source_uuid": "two", "prompt": 7}));
    let note = line(json!({"type": "date", "date": "2027-01-01"}));
    let lines = format!("{message}\n{note}\n");
    work.say_all(run, &[text("-pod/session.jsonl", &lines)])
        .await;
    let records = work.translated(run).await;
    let kept = ["unknown", "bookkeeping"].map(|kind| untranslated(&records, kind));
    assert_eq!(kept[0].len(), 1);
    assert_eq!(kept[0][0]["line"], message);
    assert!(kept[1].iter().any(|data| data["line"] == note));
}

/// Core can still be writing the last part when the run ends.
#[sqlx::test]
async fn a_part_that_lands_after_the_run_is_over_has_its_place(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let pieces = recording("large-result");
    let is_result = |piece: &ConversationPiece| matches!(piece, ConversationPiece::Text { file, .. } if !is_lines(file.as_str()));
    let (results, mut lines): (Vec<_>, Vec<_>) = pieces.into_iter().partition(is_result);
    let end = lines.pop().unwrap();
    work.say_all(
        run,
        &[&results, lines.as_slice(), slice::from_ref(&end)].concat(),
    )
    .await;
    let expected = output_of(&work.translated(run).await, "toolu_11");
    Work::forget(run);

    // The last line comes in two halves.
    let Some(ConversationPiece::Text { file, text: last }) = lines.pop() else {
        panic!("no last line");
    };
    let (start, rest) = last.split_at(20);
    lines.push(text(file.as_str(), start));
    let late = [results.as_slice(), &[text(file.as_str(), rest), end]].concat();
    let core = conversations();
    work.say_to(core.clone(), run, 0, &lines).await;
    work.now = work.now.plus(Duration::from_hours(24));
    work.run_until(|step| matches!(step, Step::End(..))).await;
    assert!(work.page_of(core.clone(), run).await.is_current);
    let mut raw = fs::OpenOptions::new()
        .append(true)
        .open(file_of(run))
        .unwrap();
    for piece in &late {
        writeln!(raw, "{}", serde_json::to_string(piece).unwrap()).unwrap();
    }
    assert!(work.page_of(core, run).await.is_current);
    let kept = fs::read_to_string(atif_of(run)).unwrap();
    let records = work.translated(run).await;
    assert_eq!(output_of(&records, "toolu_11"), expected);
    fs::remove_file(atif_of(run)).unwrap();
    work.translated(run).await;
    assert_eq!(fs::read_to_string(atif_of(run)).unwrap(), kept);
}

/// An agent can send parts too, because it can read the token of its run.
#[sqlx::test]
async fn short_lines_cannot_become_a_huge_file(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let long = format!("-pod/{}.jsonl", "x".repeat(1000));
    let pieces = [text(&long, &"x\n".repeat(30_000)), ConversationPiece::End];
    let limits = Limits {
        of_run: 1_000_000,
        free_disk: 0,
    };
    let core = conversations::limited(limits);
    work.say_to(core.clone(), run, 0, &pieces).await;
    assert!(!work.page_of(core, run).await.is_current);
    assert!(fs::metadata(atif_of(run)).unwrap().len() <= 3_000_000);
}

#[sqlx::test]
async fn a_line_that_is_hard_to_read_stays_as_a_text(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let deep = format!("{{\"x\":{}{}}}", "[".repeat(120), "]".repeat(120));
    let id = "x".repeat(300);
    let long = json!({
        "type": "user",
        "uuid": id,
        "timestamp": "2027-01-01T10:00:00Z",
        "message": {"content": "Hi"},
    });
    let result = json!({"type": "tool_result", "tool_use_id": "toolu_1", "content": "x"});
    let many = json!({
        "type": "user",
        "uuid": "many",
        "timestamp": "2027-01-01T10:00:00Z",
        "message": {"content": vec![result; 1001]},
    });
    let lines = format!("{deep}\n{long}\n{many}\n");
    let pieces = [text("-pod/session.jsonl", &lines)];
    work.say_all(run, &pieces).await;
    let unknown = untranslated(&work.translated(run).await, "unknown");
    assert_eq!(unknown.len(), 3);
    assert_eq!(unknown[0]["text"], format!("{deep}\n"));
    assert_eq!(unknown[1]["line"], long);
    assert_eq!(unknown[2]["line"], many);
}

#[sqlx::test]
async fn a_run_without_an_agent_has_no_conversation(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    sqlx::query("update run set harness = null, provider = null, model_asked = null, effort = null, setup_version = null where id = $1")
        .bind(Uuid::from_u128(run.get()))
        .execute(&work.pool)
        .await
        .unwrap();
    let missing = (StatusCode::NOT_FOUND, ErrorCode::ConversationNotFound);
    assert_eq!(work.refused_for(&path_of(run)).await, missing);
}

#[sqlx::test]
async fn a_person_reads_events_from_a_place_on(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_build).await;
    let missing = (StatusCode::NOT_FOUND, ErrorCode::ConversationNotFound);
    assert_eq!(work.refused_for(&path_of(run)).await, missing);

    let prompt = json!({
        "type": "user",
        "uuid": "one",
        "timestamp": "2027-01-01T10:00:00.000Z",
        "version": "2.1.358",
        "cwd": "/work",
        "message": {"role": "user", "content": "Fold constants"},
    });
    let position = work
        .say(
            run,
            0,
            &[text("-pod/session.jsonl", &format!("{prompt}\n"))],
        )
        .await;
    let (_, page): (_, Value) = get(&work.pool, &path_of(run)).await;
    let time = "2027-01-01T10:00:00Z";
    let made_by = json!({"harness": "claude-code", "translator": 2});
    assert_eq!(
        page["items"],
        json!([
            {"type": "meta", "meta": {
                "schema_version": "ATIF-v2.0",
                "document_type": "events",
                "extensions": {OURS: made_by},
            }},
            {"type": "event", "trajectory_id": "session", "event": {
                "event_id": "session/start",
                "timestamp": time,
                "trajectory": {
                    "agent": {"name": "claude-code", "version": "2.1.358"},
                    "environments": [{"cwd": "/work"}],
                },
            }},
            {"type": "event", "trajectory_id": "session", "event": {
                "event_id": "one",
                "timestamp": time,
                "step": {"source": "user", "content": [{"text": "Fold constants"}]},
            }},
        ])
    );
    assert_eq!(page["is_current"], true);

    let next = page["next"].as_str().unwrap();
    let query = format!("cursor={next}");
    let nothing = work.page(run, &query).await;
    assert_eq!((nothing.items.len(), nothing.next.as_str()), (0, next));
    work.say(run, position, &[ConversationPiece::End]).await;
    let end = work.page(run, &query).await.items;
    assert_eq!(untranslated(&end, "end").len(), 1);
    assert_eq!(end.len(), 1);
}

#[sqlx::test]
async fn the_rules_of_the_raw_lines_hold(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let hidden = work.until_running(is_hidden).await;
    work.say_all(hidden, &recording("failures")).await;
    let not_yet = (StatusCode::CONFLICT, ErrorCode::NotReady);
    assert_eq!(work.refused_for(&path_of(hidden)).await, not_yet);
    let eve = enroll(&work.pool, "eve").await;
    let (status, error): (_, ErrorBody) = get_as(&work.pool, eve, &path_of(hidden)).await;
    let unknown = (StatusCode::NOT_FOUND, ErrorCode::RunNotFound);
    assert_eq!((status, error.code), unknown);
    work.until_closed().await;
    assert!(work.translated(hidden).await.len() > 2);
}
