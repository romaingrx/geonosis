# Where things are

Geonosis is project management where the work also gets done. Agents plan,
build and prove a change, and plain code decides when it may land.

| Look for | Place |
| --- | --- |
| Rules for every change | [AGENTS.md](../AGENTS.md) |
| Which crate and file a piece of code goes in | [The rust skill](../.agents/skills/rust/SKILL.md) |
| The parts, what links them, and what each one promises | [architecture.md](../architecture.md) |
| What Geonosis rents, and how to create it | [infra/README.md](../infra/README.md) |
| Which crate may use which | [check-walls.sh](../scripts/check-walls.sh) |
| The path from issue to merge | [workflow.md](workflow.md) |
| What a reviewer looks for | [REVIEW.md](../REVIEW.md) |
| How to do one kind of work | [.agents/skills/](../.agents/skills) |
| What was decided, and why | [decisions/](decisions) |
| What is being built, and what comes next | [Issues](https://github.com/romaingrx/geonosis/issues) and [milestones](https://github.com/romaingrx/geonosis/milestones). Phase B is tracked in the private `poggle` repo. |
| The full plan | [Geonosis plan](https://claude.ai/artifact/3KcL9tbQQyf5MoCYAmRhYj) |

## Skills

Skills live in `.agents/skills`. `.claude/skills` is a link to that folder,
because Claude Code only looks there. Do not reuse the name of a skill that
people have in their own settings: in Claude Code, the personal one wins.
