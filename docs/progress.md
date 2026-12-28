# For a new orchestrator

The work and its state are on GitHub: [issues](https://github.com/romaingrx/geonosis/issues),
[pull requests](https://github.com/romaingrx/geonosis/pulls) and
[milestones](https://github.com/romaingrx/geonosis/milestones).
[workflow.md](workflow.md) says how they move. The
[plan](https://claude.ai/artifact/3KcL9tbQQyf5MoCYAmRhYj) says what to build and why.

This file holds only what you cannot find there. Never write a hidden check, or
a hint about one, here.

## Repos

- `poggle` is the test language of phase B.
- `poggle-checks` holds the hidden checks. No builder may open it.

## Waits for Romain

- An Anthropic API key, saved as an environment secret, for B5.
- A clear yes before `geonosis` becomes public.
- An answer to each question below.

## Questions about the plan

- `architecture.toml`: Technical design wants it from the first commit, but no
  issue in phase A owns it, and its format is first worked out in B3.
  A1 leaves it out.
- Ids are UUIDv7, but the `api` crate may use only `serde` and `utoipa`, so it
  cannot use the `uuid` type. A1 identifies an issue by its number. Settle this
  before A6.
