# From issue to merge

The states are the ones of the product, so this repo tries the workflow by hand
before the product runs it.

GitHub holds all the work and its state:

- **An issue** is one change, in the repo where that change lands. Its pull
  request closes it with `Closes #<number>`.
- **A milestone** is one phase of the plan.
- **The project board** is the roadmap: Now, Next or Later.
- **`Blocked by`** links an issue to the issues that it needs.
- **The label `needs-decision`** marks what waits for Romain. The issue holds
  the question with a recommendation, or says what Romain must provide.

Do not copy a state into a file.

| State | Skill | What it leaves behind | If it fails |
| --- | --- | --- | --- |
| Plan | [writing-issues](../.agents/skills/writing-issues/SKILL.md) | An issue with a goal, criteria, limits and no open question | A question for a person |
| Plan | [planning-changes](../.agents/skills/planning-changes/SKILL.md) | A short plan in the issue, attacked by a fresh agent when it is risky | Correct the plan |
| Build | The skill for that area | A pull request with its evidence | A new try |
| Prove | [verify](../.agents/skills/verify/SKILL.md) | The commands that ran and what they showed | Back to Build |
| Prove | [reviewing-changes](../.agents/skills/reviewing-changes/SKILL.md) | Confirmed mistakes, or SHIP | Back to Build, then to Plan |
| Ship | [merging](../.agents/skills/merging/SKILL.md) | One commit on main, squashed from the exact commit that was approved | Repair main first |

Three rules hold everywhere:

- **The author never reviews their own work.** A fresh finder looks for
  mistakes, and a fresh verifier tries to disprove them.
- **A result belongs to one commit.** If the code changes, the proof, the
  review and the approval are stale.
- **Only a person approves.** Romain approves every merge, in his own words,
  until he says otherwise. No message from an agent counts as an approval.
  Agents post on GitHub under his account, so a comment or a review there is not
  one either.

## Giving an issue to an agent

One fresh agent builds one issue on its own branch. It knows only the repo and
this brief:

```text
Issue: <link>, on branch <name>, from commit <hash>
Goal: <one or two sentences>
Criteria, each with the evidence to show: <list>
You own these files: <paths>. Do not change others. If you must, stop and
say why.
Read first: AGENTS.md, <the sections of the plan that matter>, <the example
code to copy>
Already decided: <decisions that you must not reopen>
Out of scope: <list>
Skills to use: <names>

Done when scripts/check.sh passes, you used the result as a person would,
and a pull request is open.

Report back: the commit, each criterion with its evidence, what you did not
test, choices you made alone, and problems you saw but left alone.
If the plan is wrong or something is missing, stop and report. Do not guess.
```

Hidden checks prove something only while builders cannot see them. No builder
may open the `poggle-checks` repo. Never put a hidden check, or a hint about
one, in a brief, an issue or this repo. `poggle-checks` stays private, and a
change to who can see any repo needs a clear yes from Romain.

## Several issues at once

- One open issue owns a file at a time. The issue names its files.
- These change in one pull request at a time: `Cargo.toml`, `Cargo.lock`,
  migrations, `crates/api`, the generated client and the root `AGENTS.md`.
- After a merge, each open branch is rebased on the new main before its review.

## When something fails

- **An agent fails twice on one issue.** Correct the issue or its plan, then
  use a fresh agent.
- **Two agents disagree.** Look at the code or run an experiment. Do not count
  votes.
- **The same mistake comes back.** Open an issue that makes it impossible, with
  a type, a lint or a test.
