# Review

Two results are failures of this product: wrong work that gets merged, and
good work that a person must check again by hand. Look for those first.

## Severity

- Blocker: wrong result, lost data, a leak, a way around a gate, a missing
  criterion, or a design that will force a rewrite.
- Minor: a small problem with a real effect. Report at most five.
- Old: a mistake that was there before. It does not block, unless this
  change makes it reachable.

## Questions for every change

1. Does it do what the issue asks, and nothing more?
2. Is there a smaller change with the same result?
3. Is each part in the crate and module that owns it, with one reason to change?
4. Is a rule written twice, or does a trait, type parameter or option serve only
   one case? A named function with one caller is fine.
5. Can a wrong state still be written, or an error be hidden?
6. Would the tests fail if the code were wrong?
7. Does each comment that the change adds or edits pass the
   [`code-comments`](.agents/skills/code-comments/SKILL.md) skill? List the ones
   that do not in one Minor finding. The builder fixes it before the approval.

## Look closely at

- Two workers, a lost claim, a restart in the middle, a message sent twice.
- Who may do this, and is it checked on the server?
- Text from outside that could steer an agent.
- Secrets in logs, errors, prompts and saved conversations.
- Hidden checks that a builder could read.
- Migrations on a table that already has rows.

## Evidence

Each finding gives file and line, the input or event that starts it, the
wrong result, and a fix. Follow it from a real caller. A name or a guess is
not evidence. For a design finding, show the better version.

Do not report style other than comments, what a failing check already says, or generated files.

## Result

For each criterion say: shown, test written but not run, or not met.
Return SHIP only when no blocker remains and every criterion is shown.
Say what you could not check.
