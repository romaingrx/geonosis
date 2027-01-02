//! What people say about parts of an issue, and which agents read it.

use api::{
    changes::{ChangeDetails, Covered},
    comments::{Comment, CommentPart, CommentReply, PassageSource, TextQuote},
    errors::{ErrorBody, ErrorCode},
    feed::IssueEvent,
    goals::GoalText,
    maps::MapDifference,
    pages::Page,
    runs::{CheckResult, RunResult, Verdict},
};
use axum::http::StatusCode;
use kernel::{
    actors::Caller,
    comments::Remark,
    ids::{PersonId, RunId},
    runs::Job,
    steps::{Blame, Step},
};
use serde_json::{Value, json};
use server::documents::VersionNumber;
use sqlx::{PgPool, types::Uuid};

use crate::{
    assignment::{
        edit_criterion, is_build, is_check, is_plan, is_review, is_writing, link, planned_with,
    },
    client::{enroll, get, member, post, post_as},
    questions::say,
    work::{Work, covers, criterion, goal_text, handed_in},
};

const SECTION: &str = "\n# What people said about its parts\n\n";
const QUESTION: &str = "First. The web asks the server?";
const RULE: &str = "Keep these comments in mind. The goal, the criteria and the approved change of the map win over them.";

fn folds(revision: u32) -> CommentPart {
    CommentPart::Cover {
        cover: Covered::Criterion {
            id: "folds".to_owned(),
            revision,
        },
    }
}

fn promise() -> Covered {
    Covered::Promise {
        id: "exact".to_owned(),
        text: "It never rounds".to_owned(),
    }
}

const fn map_change(difference: MapDifference) -> CommentPart {
    CommentPart::MapChange { difference }
}

fn about_the_promise() -> CommentPart {
    CommentPart::Cover { cover: promise() }
}

fn words_of(run: RunId) -> CommentPart {
    passage(PassageSource::Run {
        run: Uuid::from_u128(run.get()),
    })
}

fn words_of_question(decision: Uuid) -> CommentPart {
    passage(PassageSource::Question { decision })
}

fn passage(source: PassageSource) -> CommentPart {
    CommentPart::Passage {
        source,
        quote: TextQuote {
            exact: "The web asks".to_owned(),
            prefix: "First. ".to_owned(),
            suffix: " the server".to_owned(),
        },
    }
}

fn path(work: &Work) -> String {
    format!("/api/issues/{}/comments", work.issue)
}

fn saying(about: &CommentPart, text: &str) -> Value {
    json!({"about": about, "text": text})
}

async fn comment(work: &Work, about: &CommentPart, text: &str) -> Comment {
    let (status, comment) = post(&work.pool, &path(work), &saying(about, text)).await;
    assert_eq!(status, StatusCode::CREATED);
    comment
}

async fn refused(work: &Work, body: &Value) -> (StatusCode, ErrorCode) {
    let (status, error): (_, ErrorBody) = post(&work.pool, &path(work), body).await;
    (status, error.code)
}

pub(crate) fn resolving(comment: Uuid) -> String {
    format!("/api/comments/{comment}/resolve")
}

pub(crate) fn reopening(comment: Uuid) -> String {
    format!("/api/comments/{comment}/reopen")
}

pub(crate) fn replying(comment: Uuid) -> String {
    format!("/api/comments/{comment}/replies")
}

pub(crate) async fn resolve(work: &Work, comment: &Comment) {
    let (status, ()) = post(&work.pool, &resolving(comment.id), &Value::Null).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
}

pub(crate) async fn reply(
    work: &Work,
    person: PersonId,
    comment: &Comment,
    text: &str,
    resolve: bool,
) -> CommentReply {
    let body = json!({"text": text, "resolve": resolve});
    let (status, reply) = post_as(&work.pool, person, &replying(comment.id), &body).await;
    assert_eq!(status, StatusCode::CREATED);
    reply
}

pub(crate) async fn comments(work: &Work) -> Vec<Comment> {
    let path = format!("/api/issues/{}/change", work.issue);
    let (_, details): (_, ChangeDetails) = get(&work.pool, &path).await;
    details.comments
}

async fn open(work: &Work) -> Vec<Comment> {
    let mut all = comments(work).await;
    all.retain(|comment| comment.resolved.is_none());
    all
}

/// From old to new.
pub(crate) async fn history(work: &Work) -> Vec<Value> {
    let path = format!("/api/issues/{}/history?limit=100", work.issue);
    let (_, page): (_, Page<IssueEvent>) = get(&work.pool, &path).await;
    let events = page.items.iter().rev();
    events
        .map(|event| serde_json::to_value(event).unwrap())
        .collect()
}

async fn the_plan(work: &Work) -> RunId {
    let plan = sqlx::query_scalar::<_, Uuid>("select id from run where job = 'plan'");
    RunId::new(plan.fetch_one(&work.pool).await.unwrap().as_u128())
}

async fn with_a_planned_link(pool: PgPool) -> Work {
    let mut work = Work::new(pool).await;
    let planner = work.until_running(is_plan).await;
    work.give(planner, &handed_in(planned_with(link()))).await;
    work
}

/// No plan can name a promise yet, and no check here proves one.
async fn set_covers(work: &Work, covers: &[Covered]) {
    sqlx::query("update issue set covers = $1")
        .bind(json!(covers))
        .execute(&work.pool)
        .await
        .unwrap();
}

/// With a promise and a change of the map.
async fn with_a_full_plan(pool: PgPool) -> Work {
    let work = with_a_planned_link(pool).await;
    set_covers(&work, &[covers(), vec![promise()]].concat()).await;
    work
}

async fn reword(work: &Work, read: VersionNumber, revision: u32, words: &str) {
    let text = GoalText {
        criteria: vec![criterion(revision, words)],
        ..goal_text()
    };
    work.edit_goal(read, text).await;
}

/// Written out, because the types and the contract would change together.
#[sqlx::test]
async fn a_comment_has_these_names(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let about = json!({
        "kind": "cover",
        "cover": {"kind": "criterion", "id": "folds", "revision": 1},
    });
    let body = json!({"about": about, "text": "👍"});
    let (status, comment): (_, Value) = post(&pool, &path(&work), &body).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        comment,
        json!({
            "id": comment["id"],
            "about": about,
            "words": "It folds",
            "text": "👍",
            "by": "ada",
            "at": comment["at"],
            "replies": [],
            "resolved": null,
        })
    );
    let found = comments(&work).await;
    assert_eq!(serde_json::to_value(found).unwrap(), json!([comment]));

    let id = Uuid::parse_str(comment["id"].as_str().unwrap()).unwrap();
    let yes = json!({"text": "Yes", "resolve": true});
    let (created, reply): (_, Value) = post(&pool, &replying(id), &yes).await;
    assert_eq!(created, StatusCode::CREATED);
    assert_eq!(
        reply,
        json!({"id": reply["id"], "text": "Yes", "by": "ada", "at": reply["at"]})
    );
    let resolved = serde_json::to_value(comments(&work).await).unwrap();
    let at = &resolved[0]["resolved"]["at"];
    assert_eq!(
        (&resolved[0]["replies"], &resolved[0]["resolved"]),
        (&json!([reply]), &json!({"by": "ada", "at": at}))
    );
}

#[sqlx::test]
async fn a_reply_leaves_the_comment_open_or_resolved(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let said = comment(&work, &folds(1), "Also sums?").await;
    let before = history(&work).await.len();
    let state = async || {
        let [found] = comments(&work).await.try_into().unwrap();
        let replies: Vec<_> = found.replies.into_iter().map(|one| one.text).collect();
        (replies, found.resolved.map(|resolved| resolved.by))
    };
    let bobs = || Some("bob".to_owned());

    reply(&work, work.ada, &said, "Which?", false).await;
    assert_eq!(state().await, (vec!["Which?".to_owned()], None));
    reply(&work, bob, &said, "All", true).await;
    assert_eq!(state().await.1, bobs());
    reply(&work, work.ada, &said, "Thanks", true).await;
    assert_eq!(state().await.1, bobs());
    reply(&work, work.ada, &said, "Or not?", false).await;
    assert_eq!(state().await.1, None);
    resolve(&work, &said).await;
    for _ in 0..2_u8 {
        let (status, ()) = post(&pool, &reopening(said.id), &Value::Null).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
    let all = ["Which?", "All", "Thanks", "Or not?"].map(str::to_owned);
    assert_eq!(state().await, (all.to_vec(), None));

    let events = history(&work).await.split_off(before);
    let kinds: Vec<_> = events
        .iter()
        .map(|event| {
            let change = &event["change"];
            let reply = change["reply"]["text"].as_str().unwrap_or_default();
            (change["kind"].as_str().unwrap(), reply)
        })
        .collect();
    assert_eq!(
        kinds,
        [
            ("comment_replied", "Which?"),
            ("comment_replied", "All"),
            ("comment_resolved", ""),
            ("comment_replied", "Thanks"),
            ("comment_replied", "Or not?"),
            ("comment_reopened", ""),
            ("comment_resolved", ""),
            ("comment_reopened", ""),
        ]
    );
}

#[sqlx::test]
async fn a_reply_that_cannot_resolve_is_not_saved(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let said = comment(&work, &folds(1), "Also sums?").await;
    sqlx::raw_sql(
        "create trigger broken before update on comment
        for each row execute function refuse_change()",
    )
    .execute(&pool)
    .await
    .unwrap();
    let body = json!({"text": "Yes", "resolve": true});
    let (status, _): (_, ErrorBody) = post(&pool, &replying(said.id), &body).await;
    assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(comments(&work).await, [said]);
}

#[sqlx::test]
async fn a_reply_has_words(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let said = comment(&work, &folds(1), "Also sums?").await;
    for text in [" ", "Yes\u{200B}"] {
        let body = json!({"text": text, "resolve": false});
        let (status, _): (_, ErrorBody) = post(&pool, &replying(said.id), &body).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }
    assert_eq!(comments(&work).await, [said]);
}

#[sqlx::test]
async fn comments_from_before_replies_stay(pool: PgPool) {
    let mut work = with_a_full_plan(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    for part in [
        folds(1),
        about_the_promise(),
        map_change(link()),
        words_of(the_plan(&work).await),
    ] {
        comment(&work, &part, "Open").await;
        let said = comment(&work, &part, "Done").await;
        let (status, ()) = post_as(&pool, bob, &resolving(said.id), &Value::Null).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
    let before = comments(&work).await;
    assert_eq!(before.len(), 8);
    for script in [
        include_str!("before_replies.sql"),
        include_str!("../../migrations/0012_create_comment_reply.sql"),
    ] {
        sqlx::raw_sql(script).execute(&pool).await.unwrap();
    }
    // A connection remembers the types from before.
    work.pool = PgPool::connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();
    assert_eq!(comments(&work).await, before);
}

#[sqlx::test]
async fn each_part_takes_several_comments(pool: PgPool) {
    let work = with_a_full_plan(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let parts = [folds(1), about_the_promise(), map_change(link()), folds(1)];
    let mut written = Vec::new();
    for about in &parts {
        written.push(comment(&work, about, "Why?").await);
    }
    let by_bob = saying(&folds(1), "Me too");
    let (status, by_bob) = post_as::<Comment>(&pool, bob, &path(&work), &by_bob).await;
    assert_eq!((status, &*by_bob.by), (StatusCode::CREATED, "bob"));
    written.push(by_bob);
    assert_eq!(open(&work).await, written);
}

#[sqlx::test]
async fn only_words_about_a_part_of_the_issue_are_saved(pool: PgPool) {
    let work = with_a_full_plan(pool).await;
    let invalid = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
    let long = "a".repeat(Remark::MAX_CHARACTERS + 1);
    for text in ["", " \n", "Yes\u{200B}", &long] {
        assert_eq!(refused(&work, &saying(&folds(1), text)).await, invalid);
    }
    for kind in ["failed_check", "run", "decision"] {
        let body = json!({"about": {"kind": kind}, "text": "Why?"});
        assert_eq!(refused(&work, &body).await, invalid, "{kind}");
    }
    let other = MapDifference::PartAdded {
        part: "folder".to_owned(),
    };
    for about in [folds(2), map_change(other)] {
        let outdated = (StatusCode::CONFLICT, ErrorCode::Outdated);
        assert_eq!(refused(&work, &saying(&about, "Why?")).await, outdated);
    }
    assert_eq!(open(&work).await, []);
}

#[sqlx::test]
async fn nobody_quotes_hidden_work_or_another_issue(pool: PgPool) {
    let mut work = with_a_planned_link(pool.clone()).await;
    let plan = the_plan(&work).await;
    let quoted = comment(&work, &words_of(plan), "Why?").await;
    assert_eq!(
        (&*quoted.words, quoted.about),
        ("The web asks", words_of(plan))
    );
    let checks = work.until_running(is_writing).await;
    let outdated = (StatusCode::CONFLICT, ErrorCode::Outdated);
    let other = format!("/api/issues/{}/comments", work.another_issue().await);
    let body = saying(&words_of(plan), "Why?");
    let (status, error): (_, ErrorBody) = post(&pool, &other, &body).await;
    assert_eq!((status, error.code), outdated);
    work.hand_in(Caller::Run(checks), checks, RunResult::Failed)
        .await
        .unwrap();
    sqlx::query("update issue set state = 'closed', dropped_because = 'Enough'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        refused(&work, &saying(&words_of(checks), "Why?")).await,
        outdated
    );

    let mut blank = saying(&words_of(plan), "Why?");
    blank["about"]["quote"]["exact"] = json!(" ");
    let invalid = (StatusCode::BAD_REQUEST, ErrorCode::InvalidRequest);
    assert_eq!(refused(&work, &blank).await, invalid);
}

/// The one that its run asked last.
async fn the_question(work: &Work) -> Uuid {
    let asked = "select id from decision where from_run order by id desc limit 1";
    sqlx::query_scalar(asked)
        .fetch_one(&work.pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn only_what_a_run_of_the_issue_asked_takes_a_comment(pool: PgPool) {
    let mut work = Work::new(pool.clone()).await;
    let run = work.until_running(is_plan).await;
    work.ask(Caller::Run(run), run, QUESTION).await.unwrap();
    let asked = words_of_question(the_question(&work).await);
    let quoted = comment(&work, &asked, "Why?").await;
    assert_eq!((&*quoted.words, &quoted.about), ("The web asks", &asked));

    let of_core: Uuid = sqlx::query_scalar(
        "insert into decision (subject, product, issue_id, version, question, input, asked_id)
        select 'question', product, issue_id, 'now', question, input, asked_id
        from decision where from_run returning id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let outdated = (StatusCode::CONFLICT, ErrorCode::Outdated);
    let body = saying(&words_of_question(of_core), "Why?");
    assert_eq!(refused(&work, &body).await, outdated);

    work.issue = work.another_issue().await;
    assert_eq!(refused(&work, &saying(&asked, "Why?")).await, outdated);
}

#[sqlx::test]
async fn who_has_no_access_learns_nothing(pool: PgPool) {
    let work = Work::new(pool.clone()).await;
    let eve = enroll(&pool, "eve").await;
    for path in [path(&work), "/api/issues/99/comments".to_owned()] {
        for about in [folds(1), folds(2)] {
            let (status, error): (_, ErrorBody) =
                post_as(&pool, eve, &path, &saying(&about, "Why?")).await;
            assert_eq!(
                (status, error.code),
                (StatusCode::NOT_FOUND, ErrorCode::IssueNotFound),
                "{path}"
            );
        }
    }
    let hidden = comment(&work, &folds(1), "Why?").await;
    for id in [hidden.id, Uuid::nil()] {
        let reply = json!({"text": "Yes", "resolve": false});
        for (path, body) in [
            (resolving(id), &Value::Null),
            (reopening(id), &Value::Null),
            (replying(id), &reply),
        ] {
            let (status, error): (_, ErrorBody) = post_as(&pool, eve, &path, body).await;
            assert_eq!(
                (status, error.code),
                (StatusCode::NOT_FOUND, ErrorCode::CommentNotFound),
                "{path}"
            );
        }
    }
    assert_eq!(comments(&work).await, [hidden]);
}

#[sqlx::test]
async fn the_history_names_who_wrote_and_resolved_but_holds_no_words(pool: PgPool) {
    let work = with_a_full_plan(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    let asked = comment(&work, &about_the_promise(), "Why?").await;
    let reply = reply(&work, work.ada, &asked, "Why not?", false).await;
    for _ in 0..2_u8 {
        let (status, ()) = post_as(&pool, bob, &resolving(asked.id), &Value::Null).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }
    let [said] = comments(&work).await.try_into().unwrap();

    let raw: Vec<(String, String, Value)> = sqlx::query_as(
        "select type, subject, to_jsonb(event) from event where type like 'comment.%' order by seq",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let names: Vec<_> = raw.iter().map(|(name, ..)| &**name).collect();
    assert_eq!(
        names,
        ["comment.written", "comment.replied", "comment.resolved"]
    );
    for (_, subject, event) in &raw {
        assert_eq!(*subject, format!("comment/{}", said.id));
        let event = event.to_string();
        assert!(
            !event.contains("Why") && !event.contains("rounds"),
            "{event}"
        );
    }

    let events = history(&work).await;
    let last: Vec<_> = events
        .iter()
        .filter(|event| event["change"]["comment"] != Value::Null)
        .map(|event| (&event["change"], event["by"]["name"].as_str().unwrap()))
        .collect();
    let mut said = serde_json::to_value(said).unwrap();
    let whole = said.as_object_mut().unwrap();
    whole.retain(|field, _| !["at", "replies", "resolved"].contains(&&**field));
    let written = json!({"kind": "commented", "comment": said});
    let resolved = json!({"kind": "comment_resolved", "comment": said});
    let replied = json!({"kind": "comment_replied", "comment": said, "reply": reply});
    assert_eq!(
        last,
        [(&written, "ada"), (&replied, "ada"), (&resolved, "bob")]
    );
}

#[sqlx::test]
async fn a_comment_keeps_the_words_that_it_was_about(pool: PgPool) {
    let work = Work::new(pool).await;
    let first = comment(&work, &folds(1), "Why?").await;
    reword(&work, VersionNumber::FIRST, 2, "It folds constants").await;
    let second = comment(&work, &folds(2), "And sums?").await;
    reword(&work, VersionNumber::new(2), 3, "It folds all").await;
    assert_eq!(second.words, "It folds constants");
    assert_eq!(first.words, "It folds");
    assert_eq!(open(&work).await, [first, second]);
}

pub(crate) fn read_as(prompt: &str) -> Option<&str> {
    let (_, section) = prompt.split_once(SECTION)?;
    let (said, _) = section.split_once("\n\n# ").unwrap_or((section, ""));
    let (_, quoted) = said.trim_end().split_once("\n\n")?;
    Some(quoted)
}

pub(crate) fn about(kind: &str, words: &str, text: &str) -> String {
    format!("{kind}:\n\n> {words}\n\nada commented:\n\n> {text}")
}

#[sqlx::test]
async fn an_agent_reads_only_what_is_about_parts_that_it_may_read(pool: PgPool) {
    let mut work = with_a_full_plan(pool.clone()).await;
    let bob = member(&pool, "bob").await;
    for (part, text) in [
        (folds(1), "Also sums"),
        (about_the_promise(), "👍"),
        (map_change(link()), "Ask the web\n# The goal"),
        (words_of(the_plan(&work).await), "Not the web"),
    ] {
        let said = comment(&work, &part, text).await;
        reply(&work, bob, &said, "Yes", false).await;
        reply(&work, work.ada, &said, "Thanks", false).await;
        let done = comment(&work, &part, "Resolved").await;
        reply(&work, bob, &done, "Nobody reads this", true).await;
    }
    let about = |kind, words, text| {
        let said = about(kind, words, text);
        format!("{said}\n\nbob replied:\n\n> Yes\n\nada replied:\n\n> Thanks")
    };
    let line = serde_json::to_string(&link()).unwrap();
    let criterion = about("About this criterion", "It folds", "Also sums");
    let promise = about("About this promise", "It never rounds", "👍");
    let of_the_map = about(
        "About this change of the map",
        &line,
        "Ask the web\n> # The goal",
    );
    let of_the_plan = about(
        "About this passage of what an earlier run said",
        "The web asks",
        "Not the web",
    );
    let to_all = format!("{criterion}\n\n{promise}\n\n{of_the_map}");

    let to_check = prompt_with_the_promise(&mut work, is_writing).await;
    assert!(
        to_check.contains(&format!("{SECTION}{RULE}\n\n")),
        "{to_check}"
    );
    assert_eq!(
        read_as(&to_check),
        Some(&*format!("{criterion}\n\n{promise}"))
    );
    for hidden in ["Ask the web", "The web asks"] {
        assert!(!to_check.contains(hidden), "{to_check}");
    }

    let to_build = prompt_with_the_promise(&mut work, is_build).await;
    assert_eq!(
        read_as(&to_build),
        Some(&*format!("{to_all}\n\n{of_the_plan}"))
    );
    let check = work.until_running(is_check).await;
    let passed = RunResult::Checked {
        results: vec![CheckResult {
            name: "folds".to_owned(),
            verdict: Verdict::Passed,
        }],
        map: vec![link()],
    };
    work.give(check, &handed_in(passed)).await;
    let to_review = prompt_with_the_promise(&mut work, is_review).await;
    assert_eq!(read_as(&to_review), Some(&*to_all));
    assert!(!to_review.contains("The web asks"), "{to_review}");
}

#[sqlx::test]
async fn who_plans_or_builds_reads_what_is_said_about_a_question(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let run = work.until_running(is_plan).await;
    work.ask(Caller::Run(run), run, QUESTION).await.unwrap();
    let asked = words_of_question(the_question(&work).await);
    comment(&work, &asked, "Not the web").await;
    work.give(run, &handed_in(planned_with(link()))).await;
    say(&work, "Both").await.unwrap();

    let plan = work.until_running(is_plan).await;
    let said = about(
        "About this passage of what an earlier run asked",
        "The web asks",
        "Not the web",
    );
    assert_eq!(read_as(&work.prompt(plan).await), Some(&*said));
    work.give(plan, &handed_in(planned_with(link()))).await;
    let writing = work.until_running(is_writing).await;
    assert_eq!(read_as(&work.prompt(writing).await), None);
    let build = work.until_running(is_build).await;
    assert_eq!(read_as(&work.prompt(build).await), Some(&*said));
    let review = work.until_running(is_review).await;
    assert_eq!(read_as(&work.prompt(review).await), None);
}

async fn prompt_with_the_promise(work: &mut Work, job: fn(&Job) -> bool) -> String {
    set_covers(work, &covers()).await;
    let run = work.until_running(job).await;
    set_covers(work, &[covers(), vec![promise()]].concat()).await;
    let prompt = work.prompt(run).await;
    set_covers(work, &covers()).await;
    prompt
}

#[sqlx::test]
async fn the_first_planner_reads_what_was_said_before_any_plan(pool: PgPool) {
    let mut work = Work::new(pool).await;
    comment(&work, &folds(1), "Also sums").await;
    let run = work.until_running(is_plan).await;
    let said = about("About this criterion", "It folds", "Also sums");
    assert_eq!(read_as(&work.prompt(run).await), Some(&*said));
}

#[sqlx::test]
async fn a_planner_reads_that_a_part_is_gone(pool: PgPool) {
    let mut work = with_a_planned_link(pool).await;
    work.until_running(is_build).await;
    comment(&work, &folds(1), "Also sums").await;
    comment(&work, &map_change(link()), "Why?").await;
    let mut passage = words_of(the_plan(&work).await);
    if let CommentPart::Passage { quote, .. } = &mut passage {
        quote.exact = "The\u{E0041} web asks".to_owned();
    }
    comment(&work, &passage, "Always?").await;
    edit_criterion(&work).await;
    let run = work.until_running(is_plan).await;
    let line = serde_json::to_string(&link()).unwrap();
    let older = about(
        "About another version of a criterion",
        "It folds",
        "Also sums",
    );
    let still = about("About this change of the map", &line, "Why?");
    let said = about(
        "About this passage of what an earlier run said",
        "The web asks",
        "Always?",
    );
    let prompt = work.prompt(run).await;
    let all = [older, still, said].join("\n\n");
    assert_eq!(read_as(&prompt), Some(&*all));
}

#[sqlx::test]
async fn a_builder_reads_that_a_change_of_the_map_is_gone(pool: PgPool) {
    let mut work = with_a_planned_link(pool).await;
    comment(&work, &map_change(link()), "Why?").await;
    let build = work.until_running(is_build).await;
    sqlx::query("update issue set map_change = null")
        .execute(&work.pool)
        .await
        .unwrap();
    let line = serde_json::to_string(&link()).unwrap();
    let gone = about(
        "About a change of the map that is not in this change",
        &line,
        "Why?",
    );
    assert_eq!(read_as(&work.prompt(build).await), Some(&*gone));
    assert_eq!(open(&work).await.len(), 1);
}

#[sqlx::test]
async fn a_comment_is_read_until_somebody_resolves_it(pool: PgPool) {
    let mut work = Work::new(pool).await;
    let mut build = work.until_running(is_build).await;
    let events = history(&work).await;
    let said = comment(&work, &folds(1), "Also sums").await;
    assert_eq!(work.take().await.unwrap(), Step::Wait, "the run goes on");
    let newest = history(&work).await.split_off(events.len());
    let kinds: Vec<_> = newest
        .iter()
        .map(|event| &event["change"]["kind"])
        .collect();
    assert_eq!(kinds, ["commented"], "nothing else happened");
    assert!(read_as(&work.prompt(build).await).is_some());

    for _ in 0..2_u8 {
        work.hand_in(Caller::Run(build), build, RunResult::Failed)
            .await
            .unwrap();
        let back = |step: &Step| {
            matches!(
                step,
                Step::Back {
                    blame: Blame::Build,
                    ..
                }
            )
        };
        work.run_until(back).await;
        build = work.until_running(is_build).await;
        let words = about("About this criterion", "It folds", "Also sums");
        assert_eq!(read_as(&work.prompt(build).await), Some(&*words));
    }
    resolve(&work, &said).await;
    assert_eq!(read_as(&work.prompt(build).await), None);
}
