# Where things are

Geonosis is project management where the work also gets done. Agents plan,
build and prove a change, and plain code decides when it may land.

| Look for | Place |
| --- | --- |
| Rules for every change | [AGENTS.md](../AGENTS.md) |
| The path from issue to merge | [workflow.md](workflow.md) |
| What a reviewer looks for | [REVIEW.md](../REVIEW.md) |
| How to do one kind of work | [.agents/skills/](../.agents/skills) |
| What was decided, and why | [decisions/](decisions) |
| What is being built, and what comes next | [Issues](https://github.com/romaingrx/geonosis/issues) and [milestones](https://github.com/romaingrx/geonosis/milestones). Phase B is tracked in the private `poggle` repo. |
| The full plan | [Geonosis plan](https://claude.ai/artifact/3KcL9tbQQyf5MoCYAmRhYj) |

## Code

| Crate | Holds | May use |
| --- | --- | --- |
| `crates/kernel` | States, gates and rules, as pure functions | `thiserror` only |
| `crates/api` | Request and response types | `serde` and `utoipa` only |
| `crates/server` | Database, HTTP, the loop, GitHub and pods. Its program is `geonosis`. | `kernel` and `api` |
| `crates/geo` | The command line | `api`, never `server` or `kernel` |

`issues` is the example to copy in each crate. A new endpoint starts in
`crates/server/src/<subject>/routes.rs`; the `rust` skill has the full table.

The web page will live in `apps/web` and `packages/`, and the machine in
`infra/`. They do not exist yet.

## Skills

Skills live in `.agents/skills`. `.claude/skills` is a link to that folder,
because Claude Code only looks there. Do not reuse the name of a skill that
people have in their own settings: in Claude Code, the personal one wins.
