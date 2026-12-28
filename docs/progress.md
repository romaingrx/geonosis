# Progress

The state of the work, so that a new orchestrator can continue from this file.
The [plan](https://claude.ai/artifact/3KcL9tbQQyf5MoCYAmRhYj) says what to build and why.
Never write a hidden check, or a hint about one, here.

Last update: 28 December 2026.

## Phase

A (project setup) and B (test the ideas). Gate 1 is not passed.

| Repo | State |
| --- | --- |
| `geonosis` | A1 is merged, main is at `b7c0f4b` |
| `poggle` | Private, README only |
| `poggle-checks` | Private, README only. No builder may open it. |

## Open issues

| Issue | Branch | State |
| --- | --- | --- |
| [A2 Walls between crates](https://github.com/romaingrx/geonosis/issues/3) | `romaingrx/a2-crate-walls` | [Pull request 4](https://github.com/romaingrx/geonosis/pull/4) is open |
| [A3 One check command, hooks and CI](https://github.com/romaingrx/geonosis/issues/7) | `romaingrx/a3-check-command` | [Pull request 8](https://github.com/romaingrx/geonosis/pull/8) is open |
| [A4 Instructions, review rules and skills](https://github.com/romaingrx/geonosis/issues/5) | `romaingrx/a4-agent-instructions` | [Pull request 6](https://github.com/romaingrx/geonosis/pull/6) is in review |

A5, A6 and B0 to B7 have no issue yet.

## Waits for Romain

- Approval of the A2, A3 and A4 merges.
- Read access to `romaingrx/kamino` for the workers of A5 and A6.
- An Anthropic API key, saved as an environment secret, for B5.
- A clear yes before `geonosis` becomes public. He is open to it, with
  protections and the AGPL-3.0 license.
- An answer to each question below.

## Questions about the plan

- `architecture.toml`: Technical design wants it from the first commit, but no
  issue in phase A owns it, and its format is first worked out in B3.
  A1 leaves it out.
- Ids are UUIDv7, but the `api` crate may use only `serde` and `utoipa`, so it
  cannot use the `uuid` type. A1 identifies an issue by its number. Settle this
  before A6.

## Next steps

1. Merge A2, A3 and A4. `AGENTS.md` names `scripts/check.sh`, which A3 adds.
2. Start A5, then A6.
3. Start B0 and B1.
