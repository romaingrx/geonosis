import { type MouseEvent, useRef } from "react";
import type { HighlightCursor } from "./highlight-cursor";

export type PointerHighlight = (event: MouseEvent, id: string) => void;

/** The mouse-move handler of a list's items: the item under a moving
 *  pointer takes the highlight. `undefined` without a cursor. */
export function usePointerHighlight(
	highlight: HighlightCursor | undefined,
): PointerHighlight | undefined {
	// An item that scrolls under a still pointer gets a mouse event too. Only
	// a pointer that moved takes the highlight from the keyboard.
	const lastPointer = useRef<{ x: number; y: number }>(undefined);
	if (!highlight) return undefined;
	return (event, id) => {
		const { clientX: x, clientY: y } = event;
		if (lastPointer.current?.x === x && lastPointer.current.y === y) return;
		lastPointer.current = { x, y };
		highlight.highlight(id);
	};
}
