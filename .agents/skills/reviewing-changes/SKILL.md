---
name: reviewing-changes
description: Runs the adversarial review of a Geonosis change with fresh agents, one or more finders and then a verifier that tries to disprove them. Returns SHIP or NOT YET. Use in Prove, before a pull request goes to a person for approval, or when someone asks for an adversarial review.
---

# Adversarial review

A finder looks for mistakes, then a verifier tries to disprove them. Neither
wrote the code, and the verifier is not one of the finders. Severity, evidence and the result are defined in
[REVIEW.md](../../../REVIEW.md).

## Choose the size

| Change | Review |
| --- | --- |
| Text, renames | The check script only |
| Comments only | One finder and one verifier, only for question 7 of REVIEW.md |
| Normal feature or fix, `AGENTS.md`, `REVIEW.md`, `docs/workflow.md`, skills | One finder and one verifier |
| States, claims, merges, access, secrets, migrations | One finder each for correctness, security and design, then one verifier |

When a change fits two rows, use the larger review.

## Do the review

1. Run `scripts/check.sh` on the exact commit. If it fails, stop: the change
   goes back to Build.
2. Collect the issue with its criteria, the commit, the diff command and the
   checks that ran. Do not add your own opinion of the change.
3. Start each finder as a fresh agent with the
   [finder prompt](references/finder-prompt.md). Finders do not see each
   other's findings.
4. Give all findings to one fresh agent with the
   [verifier prompt](references/verifier-prompt.md). Do this also when the
   list is empty, because the verifier checks the criteria.
5. Post the verifier's result on the pull request, with the commit it covers.

Use a different model for the finder than for the builder when you can.

## After the review

- **SHIP.** Continue with the `merging` skill. If the comments have a finding, the
  builder fixes it first, and the verifier looks only at that fix.
- **NOT YET.** The builder fixes the blockers. The verifier then looks only at
  the fixes and at what they could break. There is no second full round.
- **A blocker remains after the fixes.** The plan is probably wrong. Go back to
  Plan with the finding.
- Old mistakes that do not block become new issues.

If you cannot start a fresh agent, say that the review was not independent.
Never report it as an adversarial review.
