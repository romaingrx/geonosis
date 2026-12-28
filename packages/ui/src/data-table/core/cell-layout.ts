import type { Column, RowData } from "@tanstack/react-table";
import type { CSSProperties } from "react";
import type { DataTableFeatures } from "./table-features";

export const PINNED_HEAD_CLASS = "sticky z-10 bg-(--table-surface)";

// Pinned body cells must mirror every background-state class the row
// primitive carries (`hover`, `data-state=*`, `has-aria-expanded`) so
// they stay in lockstep with the row across the sticky seam.
export const PINNED_CELL_CLASS = `${PINNED_HEAD_CLASS} transition-colors group-hover/row:bg-muted group-has-aria-expanded/row:bg-muted group-data-[state=highlighted]/row:bg-muted group-data-selected/row:bg-muted`;

// Bound so a long value in one row can't inflate the column past this
// width and force the whole table into horizontal scroll.
const DEFAULT_CELL_MAX_WIDTH = 320;

/** `lead` is the first column of a table without a pinned start column.
 *  It sticks to the start edge too, so a wide table keeps the first
 *  column of each row in view. */
export type ColumnPin = false | "start" | "end" | "lead";

/** The first column that scrolls, when the user pinned no column at the
 *  start. */
function isLead<TData extends RowData>(
	column: Column<DataTableFeatures, TData>,
): boolean {
	const { table } = column;
	return (
		table.getStartVisibleLeafColumns().length === 0 &&
		table.getCenterVisibleLeafColumns()[0]?.id === column.id
	);
}

// Pinned columns need `getSize()` for pixel-accurate sticky offsets;
// the other ones read `meta.userWidth` because `columnSizingFeature`
// mutates `columnDef.size` to a default of 150.
export function resolvePin<TData extends RowData>(
	column: Column<DataTableFeatures, TData>,
): { pinned: ColumnPin; width: number | undefined } {
	const userWidth = column.columnDef.meta?.userWidth;
	const pinned = column.getIsPinned();
	if (pinned === false) {
		return { pinned: isLead(column) ? "lead" : false, width: userWidth };
	}
	return { pinned, width: column.getSize() };
}

// Pin positions are logical (`start` / `end`) but the app is LTR-only
// and this math emits physical pixel offsets — not inset-inline CSS.
export function cellStyle<TData extends RowData>(
	column: Column<DataTableFeatures, TData>,
	pinned: ColumnPin,
	width: number | undefined,
): CSSProperties {
	const maxWidth = width ?? DEFAULT_CELL_MAX_WIDTH;
	if (pinned === false) return { maxWidth };
	if (pinned === "lead") return { left: 0, maxWidth };
	return {
		left: pinned === "start" ? column.getStart("start") : undefined,
		right: pinned === "end" ? column.getAfter("end") : undefined,
		width,
		minWidth: width,
		maxWidth,
	};
}
