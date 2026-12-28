# Browser review checklist

## Behavior

- Complete the changed task from its entry point.
- Verify loading, initial empty, filtered empty, success, and error states.
- Verify pending writes cannot submit twice.
- Verify rejected writes preserve input and show a useful error.
- Verify destructive action labels and confirmation.
- Verify route reload, direct navigation, and browser back/forward behavior where relevant.

## Keyboard and accessibility

- Complete the task with keyboard navigation.
- Verify accessible control names and visible focus.
- Verify dialog initial focus, containment, Escape behavior, and focus return.
- Verify hover-only actions remain available on focus and touch.
- Verify errors and asynchronous status are discoverable without color alone.

## Layout

- Check the page against [the page rules](../../ui-design-system/references/page-rules.md).
- Inspect narrow/wide viewports and both themes.
- Inspect long titles, URLs, translated labels, and missing values.
- Verify no unintended horizontal overflow or nested scrolling.
- Verify truncation retains a way to read meaningful full values.
- Verify sticky chrome does not cover focus or content.

## Motion and consistency

- Respect reduced motion.
- Verify interrupted transitions settle in the requested state.
- Use shared tokens, controls, icons, values, and loading conventions.
- Verify final screenshots match the actual source revision.

State unavailable checks explicitly. Do not call an unobserved state verified.
