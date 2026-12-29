---
name: writing-issues
description: Writes a Geonosis issue that a fresh agent can build without asking, with a goal, criteria, evidence and limits. Use in Plan, when someone describes a feature or a bug to build, or when an issue is too vague or too large.
---

# Writing issues

The reader is a fresh agent that knows only the repo and this issue.
One issue is one pull request. Split it if it needs more.

Start from [the issue template](../../../.github/ISSUE_TEMPLATE/change.md), and
keep all its headings. With `gh issue create`, pass the filled copy with
`--body-file`, without the block between the `---` lines and the comments.

Put the issue in the milestone of its phase and on the project board:

```bash
gh issue create --title "<title>" --body-file <file> --milestone "<phase>" --project "Geonosis roadmap"
```

It starts in Later. Move it to Now or Next on the board if it belongs there.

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
