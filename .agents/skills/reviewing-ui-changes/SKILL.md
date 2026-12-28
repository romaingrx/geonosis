---
name: reviewing-ui-changes
description: Reviews frontend changes for behavior, accessibility, states, responsive layout, and visual quality. Use for UI review or UI verification tooling.
---

# Review UI changes

Read the request, changed components, and applicable package instructions.
Review actual rendered behavior, not screenshots alone.
Use `REVIEW.md` for severity and evidence rules.

## Enforcement layers

1. Native lint rules enforce semantics, accessibility patterns, and import boundaries.
2. Custom Oxlint plugins enforce tokens, composition, and effect rules.
3. Component/browser tests verify behavior and available automated accessibility checks.
4. Browser review verifies task completion, focus, visual hierarchy, and layout judgment.

Do not report a passing lint result as proof that an interaction is accessible.
Do not repeat mechanical findings already owned by a failing check.
Read [automated gates](references/automated-gates.md) when changing UI verification tooling.
Read [the browser checklist](references/pr-checklist.md) for a UI review.

## Review packet

Identify the changed user flow and the states it can reach.
Include the exact source revision, executed checks, and any unavailable surface.
Use real API behavior when the change depends on server permissions or persistence.
Typed HTTP fixtures are useful for deterministic visual scenarios, but do not prove the server implementation.

## Result

Give each actionable finding a source location, trigger, visible effect, and proposed fix.
State which themes, viewports, and keyboard paths were checked.
Report unavailable checks as limitations.
Do not invent requirements or demand a broad redesign for a focused fix.
