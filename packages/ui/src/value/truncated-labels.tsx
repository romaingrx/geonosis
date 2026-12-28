import { t } from "@lingui/core/macro";
import { NO_VALUE } from "./no-value";

/**
 * Inline-before-overflow default shared by {@link TruncatedLabels},
 * {@link TruncatedValueLabels} and `<FilterChipApplied>`. Two reads as
 * "one or two", which matches the visual rhythm Linear-style filter
 * pills want; bumping the default would cascade into wrapping rules
 * the chip layout doesn't handle.
 */
export const DEFAULT_TRUNCATE_INLINE = 2;

export interface TruncatedLabelsProps {
	/** Display labels in their final order — already mapped from raw
	 * values to user-facing strings by the caller. */
	items: ReadonlyArray<string>;
	/** Items shown inline before the `+N more` suffix kicks in.
	 * Defaults to {@link DEFAULT_TRUNCATE_INLINE}. */
	max?: number;
	/** Joiner between inline items. Defaults to `", "`. */
	separator?: string;
	/** Rendered when `items` is empty. Defaults to `<NoValue />` so call
	 * sites don't have to special-case the zero case. Pass `null` to
	 * collapse to nothing. */
	emptyFallback?: React.ReactNode;
}

/**
 * Comma-joined list with a `+N more` overflow suffix. Used by filter
 * pills, applied-filter chips, and anywhere a multi-value field
 * collapses to a single line.
 *
 *     <TruncatedLabels items={["Done", "Failed", "Pending"]} max={2} />
 *     // → "Done, Failed +1 more"
 *
 * Returns a `ReactNode` (not a string) so an empty `items` collapses
 * to `<NoValue />` instead of an empty string — the visible glyph
 * matches every other "no value" placeholder in the UI.
 */
export function TruncatedLabels({
	items,
	max = DEFAULT_TRUNCATE_INLINE,
	separator = ", ",
	emptyFallback = NO_VALUE,
}: TruncatedLabelsProps) {
	if (items.length === 0) return emptyFallback;
	if (items.length <= max) return items.join(separator);
	const overflow = items.length - max;
	const shown = items.slice(0, max).join(separator);
	return t`${shown} +${overflow} more`;
}
