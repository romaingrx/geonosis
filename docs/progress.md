# Progress

The state of the work, so that a new orchestrator can continue from this file.
The [plan](https://claude.ai/artifact/3KcL9tbQQyf5MoCYAmRhYj) says what to build and why.
Never write a hidden check, or a hint about one, here.

Last update: 28 December 2026.

## Phase

A (project setup) and B (test the ideas). Gate 1 is not passed.

| Repo | State |
| --- | --- |
| `geonosis` | A1 is on branch `romaingrx/a1-workspace` |
| `poggle` | Private, README only |
| `poggle-checks` | Private, README only. No builder may open it. |

## Open issues

| Issue | Branch | State |
| --- | --- | --- |
| [A1 Workspace](https://github.com/romaingrx/geonosis/issues/1) | `romaingrx/a1-workspace` | Waits for Romain's approval to merge |

A2 to A6 and B0 to B7 have no issue yet.

## Waits for Romain

- Approval of the A1 merge.
- Read access to `romaingrx/kamino` for the workers of A5 and A6.
- An Anthropic API key, saved as an environment secret, for B5.
- An answer to each question below.

## Questions about the plan

- `architecture.toml`: Technical design wants it from the first commit, but no
  issue in phase A owns it, and its format is first worked out in B3.
  A1 leaves it out.
- Ids are UUIDv7, but the `api` crate may use only `serde` and `utoipa`, so it
  cannot use the `uuid` type. A1 identifies an issue by its number. Settle this
  before A6.

## Next steps

1. Merge A1.
2. Start A2 and A4, which can run at the same time.
3. Start B0 and B1.
