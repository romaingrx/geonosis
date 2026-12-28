import type { MouseEvent } from "react";

/**
 * The click handlers of the checkbox that selects a row. A click
 * toggles the row, and Shift with a click selects a range. The browser
 * grows the text selection on the mouse down, so Shift there must not
 * select the text of the page. The click stops at the checkbox, so it
 * never reaches the row.
 */
export function rangeClickProps(onToggle: (range: boolean) => void) {
	return {
		onMouseDown: (event: MouseEvent) => {
			if (event.shiftKey) event.preventDefault();
		},
		onClick: (event: MouseEvent) => {
			event.stopPropagation();
			event.preventDefault();
			onToggle(event.shiftKey);
		},
	};
}
