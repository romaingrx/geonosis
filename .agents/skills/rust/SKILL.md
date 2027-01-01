---
name: rust
description: Writes Rust for the Geonosis crates, covering where code goes, errors, async code, sqlx and tests. Use when adding or changing anything under crates/, such as a new endpoint, command or query.
---

# Rust

When a lint refuses your code, fix the cause. An exception needs
`#[expect(lint, reason = "...")]` on the smallest item.

## Where code goes

| Code | Place |
| --- | --- |
| A rule | `crates/kernel/src/<subject>.rs`, as a pure function |
| What a state needs before the next one | `crates/kernel/src/gates/<state>.rs` |
| What core does next | `crates/kernel/src/steps/` |
| How core does it outside | `crates/server/src/reconciler.rs` |
| A type sent over HTTP | `crates/api/src/<subject>.rs` |
| An endpoint | `crates/server/src/<subject>/routes.rs`, in `routes()` and in `Contract`. A new subject also joins `subjects()` in `app.rs`. |
| A decision or a write | `crates/server/src/<subject>/service.rs`, or a file with the name of one long step, such as `runs/hand_in.rs`. A subject of one file, such as `claims.rs`, holds its own. |
| The stored model and its facts | `crates/server/src/<subject>.rs` |
| All SQL of a subject | `crates/server/src/<subject>/store.rs` |
| A conversion that several subjects need | `crates/server/src/wire.rs` |
| A command | `crates/geo/src/<subject>.rs`, started from `main.rs` |

A subject without a decision or a write needs no `service.rs`. An endpoint for
pods goes in `pod_subjects()`, never in `subjects()`. Both are in the same contract.

## Services

A service is a struct around the `Context` of one request, which holds the pool and
the caller. A route asks for it with `Depends`, as in FastAPI:

```rust
pub struct Issues(Context);

impl From<Context> for Issues {
    fn from(context: Context) -> Self {
        Self(context)
    }
}

async fn create_issue(
    Depends(issues): Depends<Issues>,
    Json(new): Json<NewIssue>,
) -> Result<(StatusCode, Json<Issue>), Failure> {
    let product = ProductName::parse(&new.product.0)?;
    let title = Title::parse(&new.title)?;
    let issue = issues.create(&product, &title).await?;
    Ok((StatusCode::CREATED, Json(issue.into())))
}
```

- A listener says once, in `state.rs`, how a request becomes a `Context`. Today only
  the one for people does. A route of another listener that asks for a service does not
  compile before its listener says so too. What all services need next joins `Context`.
  What one route needs next is another extractor.
- Without a request, such as in a test, `Context::new(pool, caller).into()` gives the
  same service. Core is no caller: only `steps::take`, the `people` that the server adds
  when it starts, and the command that saves a map begin their change with `Change::by_core`,
  which needs no role. It shares the functions below the services.
- A service reads as a list of steps: `begin`, lock, `authorize`, decide, write,
  record, save. Give no other answer about the saved state before `authorize`, or it shows
  that something hidden exists. Parsing, wording, facts and longer rules have their own places.
- Parse at the edge into a type with a private field, such as `Title::parse`. A
  service takes only such types. What needs the saved state to be judged, such as a
  plan or the result of a run, is checked under the lock, in its own module.
- Give a value its own type, with a named constructor for each way to make it, such
  as `Choice::yes()`. A text column with a rule goes through `columns.rs`.
- What a service does inside the change of another one is a function that takes the
  connection. It returns an `Entry` for each fact that the history has to keep.
- A fact is built next to its model, as in `goal.created()`.

## Contract

A kernel type never goes over HTTP. The server turns it into the API type with
one exhaustive `match`. API types use `deny_unknown_fields`, except `PageQuery` and
the query types with the filters next to it. An optional field that the server always
sends has `#[schema(required)]`.

The types in `crates/api` are the only source of the contract. A list returns
`Page<T>` and reads its `PageQuery` through `Slice`. An endpoint names
`UsualErrors` and adds only its own errors.

Write a trait only when two versions exist. `Source`, `Rule`, `Harness` and `Content`
are the exceptions, because they are the places where others add their own. So are `Pods` and
`CodeHost`, because core is tested with a fake outside.

## Errors

- One `thiserror` enum for each subject. A variant names what went wrong, and
  keeps its cause with `#[from]` or `#[source]`.
- Return the error. Handle it once, where someone can act: the route turns it
  into a status and a stable code, and `main` prints it and fails.
- Do not turn an error into `None`, a default or a log line.
- An outside message never holds SQL, a path or a secret.

## Async

- Never hold a lock or a transaction across a call to another service.
- Give every call that leaves the process a time limit.
- Do not block a task. Use `tokio::task::spawn_blocking` for slow work without
  `await`.
- Keep the handle of a spawned task, and handle its error.
- A future can be dropped at any `await`. Work that must finish is saved first
  and repeated after a restart.

## sqlx

- Use `query!` and `query_as!`, so SQL is checked at compile time. After a
  change, run `just generate` and commit the `.sqlx` folder.
- Each write goes through `history::Change`, so the state and its history
  are saved together. A function of a store takes the connection, so that one
  `Change` can write several subjects. Record one fact for each of them.
- An event from outside goes through `receive` on a change of core, with everything that it
  leads to. When `save` returns `Saved::Before`, it was handled already.
- Read an id as `id as "id: KeyColumn"`, so the model holds its own id type.
- A new enum in Postgres needs a line in `tests/it/columns.rs`, and a new rule
  needs a row that breaks it in `tests/it/records.rs`.
- Share a part between stores only when both need it today. There is no generic
  store: each query is written out.
- Lock a row with `for no key update`. The history points at runs and people, so
  `for update` on them can end in a deadlock.
- Put the condition in the `UPDATE`, such as the expected state or claim number,
  and check that one row changed. Do not read first and write later.
- After the first real installation, never edit a migration. Add a new one that
  the previous version can still read and write, because an update can be rolled
  back by one version.

## Tests

- Tests are modules of `crates/<crate>/tests/it/main.rs`.
- Do not make a function public for a test.
- Test an endpoint through `server::people_app()` or `server::pods_app()`, against a real Postgres.
  `#[sqlx::test]` gives each test its own database. To run some of them:
  `scripts/with-postgres.sh cargo test --package server --package geo <name>`.
- The client of the tests compares each answer with the contract: its status and
  its fields. For a new object, also write one whole answer out as JSON.
- Name a test after the behavior: `an_unknown_issue_is_not_found`.
- For a rule that holds for every input, use proptest and keep each failing
  case as an example.
- For a bug, watch the test fail before you fix the code.
