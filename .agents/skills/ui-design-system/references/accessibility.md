# Accessibility

Use semantic HTML before adding ARIA.
Use a button for an action and a link for navigation.
Every interactive control needs an accessible name.
An icon-only action needs a name independent of a tooltip.

## Keyboard and focus

All primary flows must work with the keyboard.
Keep visible focus indicators in both themes.
Preserve logical focus order and focus return after a dialog closes.
Use Base UI's overlay and focus machinery instead of a second manual focus trap.
A covered overlay must not retain active keyboard commands.
Do not hide a focused element behind a sticky header or outside a scroll container.

## Forms

Associate each control with its label, hint, and error.
Group related choices with the appropriate semantics.
Show server errors in a discoverable location and preserve the user's values.
A pending form must prevent duplicate writes without removing its context.
Do not rely on color alone for required, selected, invalid, or disabled state.

## Dynamic content

Announce meaningful asynchronous status when a visual update would otherwise be missed.
Avoid announcing each keystroke or unrelated background refetch.
Keep a loading region's accessible name stable.
Use reduced-motion preferences for optional movement.

## Verification

Use existing axe helpers for primitive tests where available.
Automated checks do not prove focus order, understandable labels, or successful task completion.
Verify actual keyboard interaction and real browser contrast.
Test narrow/wide viewports, both color schemes, long copy, and enlarged text.
Report any interaction or browser verification that was unavailable.
