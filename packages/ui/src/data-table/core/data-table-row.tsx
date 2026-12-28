import { flexRender } from "@tanstack/react-table";
import type { Cell, Row, RowData } from "@tanstack/react-table";
import type { ReactElement, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { TableCell, TableRow } from "../../ui/table";
import {
	type HighlightCursor,
	type PointerHighlight,
	SelectionCheckbox,
	useHighlightItem,
} from "../highlight";
import { cellStyle, PINNED_CELL_CLASS, resolvePin } from "./cell-layout";
import type { DataTableFeatures } from "./table-features";

// A table with a highlight shows the focused row as the highlighted row,
// so only a table without one needs the ring. The ring rides the anchor,
// not the row: a `<tr>` inside a `border-collapse: collapse` table
// (Tailwind's preflight default) paints no box-shadow.
const FOCUS_RING_CLASS =
	"focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40";

// One anchor cannot span a `<tr>`, so each linked cell gets an empty
// anchor over it. The cell content stays outside the anchor, so screen
// readers read it as plain cell text. The first anchor is the named
// link and tab stop of the row, and screen readers skip the others.
// The anchor takes the pointer, so a tooltip or a `title` on the
// content does not open.
const CELL_OVERLAY_CLASS = "absolute inset-0 focus-visible:outline-none";

// A table column shrinks to the smallest width of its content, and that is
// zero for content that truncates itself, such as a `PersonChip`. `w-max`
// makes the full text count, up to the maximum width of the cell. The two
// `full` bounds keep the box as wide as the cell.
const CELL_CONTENT_CLASS = "w-max max-w-full min-w-full truncate";

/** What `DataTable` or `DataList` hands the consumer's link element: its
 *  box, the tab stop, the name of the row link or `aria-hidden` for a
 *  table overlay, and the content of a list row. */
interface RowLinkProps {
	className: string;
	tabIndex: number;
	"aria-label"?: string;
	"aria-hidden"?: true;
	children?: ReactNode;
}

/** Renders the navigation element of one table cell, or of one list
 *  row around its content. The consumer supplies the element — this
 *  package knows no router — and applies the props above to it. */
export type RowLinkRenderer<TData extends RowData> = (
	row: TData,
	props: RowLinkProps,
) => ReactElement;

/** The row link of a table, and the name of each row link. */
export interface TableRowLink<TData extends RowData> {
	render: RowLinkRenderer<TData>;
	title: (row: TData) => string;
}

const HIDDEN_OVERLAY_PROPS: RowLinkProps = {
	className: CELL_OVERLAY_CLASS,
	tabIndex: -1,
	"aria-hidden": true,
};

export interface DataTableRowProps<TData extends RowData> {
	row: Row<DataTableFeatures, TData>;
	rowLink: TableRowLink<TData> | undefined;
	highlight: HighlightCursor | undefined;
	/** Called when the pointer moves over the row. */
	onPointerMove: PointerHighlight | undefined;
}

/** One body row. */
export function DataTableRow<TData extends RowData>({
	row,
	rowLink,
	highlight,
	onPointerMove,
}: DataTableRowProps<TData>) {
	const itemProps = useHighlightItem(highlight, row.id, onPointerMove);
	const cells = row.getVisibleCells();
	const linked = (cell: Cell<DataTableFeatures, TData>) =>
		rowLink !== undefined && cell.column.columnDef.meta?.rowLink !== false;
	const tabStop = cells.find((cell) => linked(cell));
	const title = tabStop && rowLink?.title(row.original);
	if (title === "") {
		throw new Error("A row link must have a name, not an empty `rowTitle`.");
	}
	const namedProps: RowLinkProps = {
		className: cn(CELL_OVERLAY_CLASS, !highlight && FOCUS_RING_CLASS),
		tabIndex: 0,
		...(title !== undefined && { "aria-label": title }),
	};
	const [first] = cells;
	return (
		<TableRow
			{...itemProps}
			// The `<TableRow>` primitive carries no highlight styling.
			className="data-selected:bg-muted data-[state=highlighted]:bg-muted"
		>
			{cells.map((cell) => (
				<DataTableCell
					key={cell.id}
					cell={cell}
					checkbox={
						highlight?.selection && cell === first ? (
							<SelectionCheckbox
								selection={highlight.selection}
								id={row.id}
								selected={itemProps["data-selected"] === true}
								title={title}
							/>
						) : undefined
					}
					overlay={
						rowLink && linked(cell)
							? rowLink.render(
									row.original,
									cell === tabStop ? namedProps : HIDDEN_OVERLAY_PROPS,
								)
							: undefined
					}
				/>
			))}
		</TableRow>
	);
}

function DataTableCell<TData extends RowData>({
	cell,
	checkbox,
	overlay,
}: {
	cell: Cell<DataTableFeatures, TData>;
	/** The selection checkbox, in the gutter of the first cell. */
	checkbox: ReactElement | undefined;
	overlay: ReactElement | undefined;
}) {
	const meta = cell.column.columnDef.meta;
	const { pinned, width } = resolvePin(cell.column);
	const rendered = flexRender(cell.column.columnDef.cell, cell.getContext());
	return (
		<TableCell
			className={cn(
				meta?.align === "right" && "text-right tabular-nums",
				meta?.align === "center" && "text-center",
				pinned !== false && PINNED_CELL_CLASS,
				(overlay ?? checkbox) !== undefined && pinned === false && "relative",
				meta?.cellClassName,
			)}
			style={cellStyle(cell.column, pinned, width)}
		>
			{meta?.truncate === false ? (
				rendered
			) : (
				<div className={CELL_CONTENT_CLASS}>{rendered}</div>
			)}
			{overlay}
			{checkbox}
		</TableCell>
	);
}
