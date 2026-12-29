import { useState } from "react";

export interface ShowMore<T> {
	/** Every item while expanded; the first items while collapsed. */
	shown: ReadonlyArray<T>;
	/** The count of items that the collapsed list hides. */
	hidden: number;
	expanded: boolean;
	toggle: () => void;
}

/**
 * The state of a list that shows its first items until the reader asks
 * for all of them. `first` is a count, or a test that keeps an item in
 * the collapsed list.
 */
export function useShowMore<T>(
	items: ReadonlyArray<T>,
	first: number | ((item: T) => boolean),
): ShowMore<T> {
	const [expanded, setExpanded] = useState(false);
	const collapsed =
		typeof first === "function"
			? items.filter((item) => first(item))
			: items.slice(0, first);
	return {
		shown: expanded ? items : collapsed,
		hidden: items.length - collapsed.length,
		expanded,
		toggle: () => setExpanded((open) => !open),
	};
}
