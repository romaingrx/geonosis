import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { rangeClickProps } from "../../lib/range-click";
import { cn } from "../../lib/utils";
import { Checkbox } from "../../ui/checkbox";
import type { SelectionCursor } from "./highlight-cursor";

/**
 * The root of a list with a selection. It makes room for the
 * checkbox of each table row in the gutter before the first cell, and it
 * clears the selection on an Escape from inside the list. A global
 * command holds Escape, so the list cannot register it as a command.
 */
export function SelectionScope({
	selection,
	children,
}: {
	selection: SelectionCursor | undefined;
	children: ReactNode;
}) {
	if (selection === undefined) return children;
	return (
		// oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the handler only takes the Escape that bubbles from a row; the rows are the interactive surface.
		<div
			onKeyDown={selection.onKeyDown}
			className="group/selection contents [&_td:first-child]:pl-9 [&_th:first-child]:pl-9"
		>
			{children}
		</div>
	);
}

/**
 * The checkbox of one row, in the gutter before the first cell.
 * It shows on the hover of its row, and on every row while a rendered
 * row of the list is selected. The scope reads the rendered rows and not
 * the store, so a selected row that left the list counts for nothing.
 * Shift with a click selects the range from the last toggled row.
 */
export function SelectionCheckbox({
	selection,
	id,
	selected,
	title,
}: {
	selection: SelectionCursor;
	id: string;
	/** The row reads its own flag (`useHighlightItem`), so the checkbox
	 *  takes it and does not subscribe again. */
	selected: boolean;
	/** The name of the row, for the accessible name of the checkbox. */
	title: string | undefined;
}) {
	return (
		<Checkbox
			checked={selected}
			// X selects from the keyboard, so the row keeps one tab stop.
			tabIndex={-1}
			aria-label={title === undefined ? t`Select row` : t`Select ${title}`}
			// The row link sits under the gutter, so the click stops here.
			{...rangeClickProps((range) =>
				range ? selection.selectTo(id) : selection.toggle(id),
			)}
			className={cn(
				"absolute top-1/2 left-2.5 z-10 -translate-y-1/2 opacity-0 transition-opacity group-hover/row:opacity-100 group-has-data-selected/selection:opacity-100",
				selected && "opacity-100",
			)}
		/>
	);
}
