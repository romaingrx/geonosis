---
name: ui-design-system
description: Builds layouts and components with Geonosis tokens, shared primitives, value displays, and accessible states. Use for UI structure or design-system work.
---

# UI design system

Read `packages/ui/AGENTS.md` before adding a shared component.
Use existing Base UI primitives and semantic tokens.
Search shared components and the current feature before creating a visual primitive.

## Structure and presentation

Keep primitives in `ui`, reusable composites in `components`, and page layouts in `patterns`.
A lower tier must not import a higher tier.
Keep API calls, application routes, and entity permission decisions outside UI.
Use variants and slots rather than several unrelated boolean props.
Use the shared icon catalog rather than importing an icon package directly.

## Values and copy

Use `@geonosis/ui/value` for scalar values and `<NoValue />` for missing display values.
Do not render an empty string, a fake zero, or a custom dash as a missing value.
Read [value primitives](references/value-primitives.md) before adding another icon/value wrapper.
Use one localized enum metadata map for repeated status or category presentation.
Use semantic lifecycle/status tokens rather than arbitrary per-feature colors.

## States

Every data view needs loading, initial empty, filtered empty, error, and success behavior.
A busy action must remain identifiable while showing progress.
Keep a row's actions discoverable by keyboard as well as pointer hover.
A destructive action must have an accurate label and required confirmation.

## Layout

Use semantic spacing, radius, typography, control-size, and color tokens.
Keep application scrolling and nested overflow deliberate.
A long title, URL, translated label, or narrow viewport must not break the layout.
Use truncation with a way to read the full value when the value matters.
Do not use a tooltip as the only accessible label.

## Accessibility and interaction

Read [accessibility](references/accessibility.md) for focus, keyboard, dialogs, and forms.
Preserve Base UI focus management and semantics when composing wrappers.
Use a real button or link for an action rather than a clickable generic element.
Respect reduced motion and visible focus.

## Verification

Run shared UI lint, type checks, and behavior tests after primitive changes.
Use `reviewing-ui-changes` for browser and interaction review.
Check narrow/wide viewports, light/dark themes, long content, keyboard behavior, and translated copy.
Do not raise budgets or silence design-token rules to conceal a layout problem.
