---
name: writing-issues
description: Writes a Geonosis issue that a fresh agent can build without asking, with a goal, criteria, evidence and limits. Use in Plan, when someone describes a feature or a bug to build, or when an issue is too vague or too large.
---

# Writing issues

The reader is a fresh agent that knows only the repo and this issue.
One issue is one pull request. Split it if it needs more.

Use the issue template of the repo if there is one. Its headings win over these.
Put the issue in the milestone of its phase, and in Now, Next or Later on the
project board.

## Template

```markdown
## Goal
<One or two sentences: what will be true, and for whom.>

## Context
<What a fresh agent cannot find in the repo. Link decisions.>

## Criteria and evidence
- When <this happens>, the system <does that>. Evidence: <test, screenshot or output>.

## Parts of the map that change
<Parts, links, interfaces, data, access or libraries. Or "none".>

## Files it owns
<Paths. One open issue owns a file at a time.>

## Out of scope
<What a builder could think is included.>

## Open questions
<"None" before the issue leaves Plan.>
```

## Criteria

- One behavior in each criterion, in words that a person can approve.
- Include the case that must fail, not only the one that works.
- Name evidence that would look different if the code were wrong. "The tests
  pass" is not evidence. Name the test.
- State the result, not the code. How to build it belongs in the plan.
- If a rule must hold for every input, say it as a rule, so that it can be
  tested on random cases.

## Ready

An issue is ready when it has no open question, each criterion has its
evidence, and a person approved it. Search `docs/decisions/` and the open
issues first, so that you do not ask what is already answered.

After approval, the criteria are frozen. A change to them needs a new approval.
