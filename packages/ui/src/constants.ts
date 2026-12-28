/**
 * Cross-component defaults for `@geonosis/ui`. Keep truly shared values
 * here so a change in one place propagates everywhere. Component-local
 * constants (sidebar widths, etc.) stay co-located with the component.
 */

/**
 * Debounce window for search-style inputs (`<SearchInput>` and any
 * other typeahead). Short enough to feel responsive, long enough to
 * avoid hammering the server on every keystroke. Caller can override
 * per-instance via the `debounce` prop.
 */
export const DEFAULT_SEARCH_DEBOUNCE_MS = 300;

/**
 * How long a pointer, a focus, or a highlight stays on a destination
 * before its data preloads. Shared, so that every preload on intent
 * waits the same time.
 */
export const INTENT_PRELOAD_DELAY_MS = 120;

/** The fraction digits of `<FloatValue>` and `formatFloat()` without a
 *  `decimals` option. */
export const DEFAULT_FLOAT_DECIMALS = 3;
