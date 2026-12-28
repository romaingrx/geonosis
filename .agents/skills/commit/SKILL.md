---
name: commit
description: Creates a conventional commit from staged changes when the user requests a commit.
---

# Commit staged changes

Review `git diff --staged` before creating the commit.
Include only the authorized change. Do not stage unrelated work from another contributor.

Use `type(scope): description` with an imperative subject under 72 characters.
Use `feat`, `fix`, `docs`, `style`, `refactor`, `test`, or `chore` for the type.
Use a scope when it helps identify the affected area.

Describe the concrete changes in the body. Group them by feature or area.
Include relevant verification and material limitations when they help a reviewer.
Do not add co-author or AI-assistance trailers.

Run required checks from `AGENTS.md` before publishing.
Do not bypass signing or hooks to hide a failed check.
A request to commit does not authorize a merge or deployment.
