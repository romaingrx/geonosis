---
name: rust
description: Writes Rust for the Geonosis crates, covering where code goes, errors, async code, sqlx and tests. Use when adding or changing anything under crates/, such as a new endpoint, command or query.
---

# Rust

The lints in `Cargo.toml` and `clippy.toml` already refuse `unwrap`, `panic`,
`as`, indexing, wildcard matches and `mod.rs`. Fix the cause. An exception needs
`#[expect(lint, reason = "...")]` on the smallest item.

## Where code goes

| Code | Place |
| --- | --- |
| A state, gate or rule | `crates/kernel/src/<subject>.rs`, as a pure function |
| A type sent over HTTP | `crates/api/src/<subject>.rs` |
| An endpoint | `crates/server/src/<subject>/routes.rs`, in `routes()` and in `Contract`. `lib.rs` adds a new subject to `app()` and `openapi()`. |
| A decision or a write | `crates/server/src/<subject>/service.rs` |
| SQL | `crates/server/src/<subject>/store.rs` |
| A command | `crates/geo/src/<subject>.rs`, started from `main.rs` |

Copy `issues`. A subject without a decision or a write needs no `service.rs`.

A kernel type never goes over HTTP. The server turns it into the API type with
one exhaustive `match`. API types use `deny_unknown_fields`.

Write a trait only when two versions exist.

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
- The state and its history are written in one transaction.
- Put the condition in the `UPDATE`, such as the expected state or claim number,
  and check that one row changed. Do not read first and write later.
- After the first real installation, never edit a migration. Add a new one that
  the previous version can still read.

## Tests

- Tests live in `crates/<crate>/tests/it/`, as modules of `main.rs`. Never in
  `src/`.
- Use only public functions. Do not make a function public for a test.
- Test an endpoint through `server::app()`, against a real Postgres.
  `#[sqlx::test]` gives each test its own database. To run some of them:
  `scripts/with-postgres.sh cargo test --package server <name>`.
- Name a test after the behavior: `an_unknown_issue_is_not_found`.
- For a rule that holds for every input, use proptest and keep each failing
  case as an example.
- For a bug, watch the test fail before you fix the code.
