---
name: ui-design-system
description: Builds layouts and components with Geonosis tokens, shared primitives, value displays, and accessible states. Use for UI structure or design-system work.
---

# UI design system

Read `packages/ui/AGENTS.md` before adding a shared component.
Use existing Base UI primitives and semantic tokens.
Search shared components and the current feature before creating a visual primitive.

## Pages

Read [the page rules](references/page-rules.md) before building or changing a page.
They say where the accent and red may appear, and how a list, a phone page and an empty page look.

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

## Color and shape

`packages/ui/src/styles/brand.css` holds every raw color, size and font, one line per color with its light and its dark value.
`theme.css` maps those values to the roles that components use.
To change the identity, change only `brand.css`. The tests in `packages/ui/tests/styles/` check the contrast.

- `primary` is the accent, for a text or a dot that rule 5 of the page rules allows. `primary-fill` is the fill of the main button, with `primary-fill-foreground` on it.
- `accent` is the fill of a hovered or selected row, not the accent color. On a `well` or `muted` fill, a hover is `track`.
- `icon-muted` is for a quiet icon, never for a text.
- Done is a gray check. There is no success or warning color: add one when a screen needs it.
- Checkboxes, switches and selected dates use the text color.
- `shadow-float` is for floating windows only. Everything else has a border.
- An icon is 16 px. A list row is `h-row`, which grows on a phone.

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
