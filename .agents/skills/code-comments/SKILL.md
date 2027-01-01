---
name: code-comments
description: Writes and reviews code comments and published API text. Use for comment changes, explanations of constraints, or doc comment review.
---

# Code comments

Write the code first. Most code needs no comment.
A comment gives a reason that the code cannot show, in as few words as possible.
One line is normal, and three lines of text are the limit.
If the reason needs more, first make the code or its names clearer.

## Useful reasons

- An external library, browser, protocol, or database constraint.
- A decision and the alternative that the implementation rejects.
- A concrete hazard that a later edit can introduce.
- A measured cost with its relevant context.

Shorten a long explanation to its reason. Do not delete the reason with it.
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

Write no `# Errors` section that only repeats the error type.

## Review

Check that the reason remains true without the diff or conversation.
Remove a comment that repeats the code, the name, the types or another comment.
The lints check only the length, so judge the meaning yourself.
