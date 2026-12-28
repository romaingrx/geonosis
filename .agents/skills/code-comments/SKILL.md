---
name: code-comments
description: Writes and reviews code comments and published API text. Use for comment changes, explanations of constraints, or doc comment review.
---

# Code comments

Write the code first. Add a comment only when the code cannot explain the reason.
A comment must add information beyond the name and signature.

## Useful reasons

- An external library, browser, protocol, or database constraint.
- A decision and the alternative that the implementation rejects.
- A concrete hazard that a later edit can introduce.
- A measured cost with its relevant context.

Do not remove a useful explanation merely because it is long.
Do not narrate a change with "previously", "renamed", or "moved from".
Keep change history in commits and PRs.

## References

Prefer a stable, versioned source when a citation explains a non-obvious constraint.
Do not depend on a private issue or a conversation to explain current code.
State the reason directly when no stable local record exists.
A living document section can change. Do not use its heading as the only reason for a rule.

Migrations can explain what deployed code still reads.
Regression tests can name the failure they preserve.
These comments need historical context because that context is part of their purpose.

## Published API text

Doc comments on types in `crates/api` and on routes with a `utoipa` attribute feed the generated OpenAPI contract.
They describe product behavior for an API consumer.
Use Markdown and clear endpoint behavior. Avoid Rust module names and unexplained implementation details.
Run `just generate` after changing them and include the generated changes.

The `# Errors` section that Clippy asks for says when a public function fails, not how.

## Review

Check that the reason remains true without the diff or conversation.
Remove a comment that only repeats the next line.
Do not replace judgment about meaning with a broad text rule or a suppression.
