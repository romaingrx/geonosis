import type { MouseEvent } from "react";
import type { HighlightCursor } from "./highlight-cursor";
import {
	createHighlightStore,
	useIsHighlighted,
	useIsSelected,
} from "./highlight-store";
import type { PointerHighlight } from "./use-pointer-highlight";

/** The props of one list item that the highlight cursor reads and sets. */
export interface HighlightItemProps {
	"data-row-id": string;
	"data-state": "highlighted" | undefined;
	"data-selected": true | undefined;
	onMouseMove: ((event: MouseEvent) => void) | undefined;
	onFocus: (() => void) | undefined;
}

/** A list without a highlight reads this store, which never changes. */
const NO_HIGHLIGHT = createHighlightStore();

/** The item reads only its own flags, so a move of the highlight renders
 *  this item again and not the list. */
export function useHighlightItem(
	highlight: HighlightCursor | undefined,
	id: string,
	onPointerMove: PointerHighlight | undefined,
): HighlightItemProps {
	const store = highlight?.store ?? NO_HIGHLIGHT;
	const highlighted = useIsHighlighted(store, id);
	const selected = useIsSelected(store, highlight?.selection?.view, id);
	return {
		"data-row-id": id,
		"data-state": highlighted ? "highlighted" : undefined,
		"data-selected": selected || undefined,
		onMouseMove: onPointerMove
			? (event) => onPointerMove(event, id)
			: undefined,
		onFocus: highlight ? () => highlight.highlight(id) : undefined,
	};
}
