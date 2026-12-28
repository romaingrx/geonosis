import { flexRender } from "@tanstack/react-table";
import type { Column, Header, RowData } from "@tanstack/react-table";
import { type ComponentProps, type ReactNode } from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";
import {
	TableBody,
	TableCell,
	Table as TableEl,
	TableHead,
	TableHeader,
	TableRow,
} from "../../ui/table";
import { type HighlightCursor, usePointerHighlight } from "../highlight";
import { cellStyle, PINNED_HEAD_CLASS, resolvePin } from "./cell-layout";
import { listFields } from "./data-list-row";
import {
	DataTableRow,
	type RowLinkRenderer,
	type TableRowLink,
} from "./data-table-row";
import { PhoneRow } from "./phone-row";
import { RowMenus, rowControls } from "./row-menus";
import type { DataTableFeatures } from "./table-features";
import type { DataTableInstance } from "./table-types";
import { type ColumnSortDirection, useColumnSort } from "./use-column-sort";

interface DataTableProps<TData extends RowData> {
	/** TanStack table instance — built upstream by `useEntityTable` (or
	 *  a direct `useTable` call for non-list-page consumers).
	 *  DataTable is a pure renderer over this handle: sorting,
	 *  visibility, pinning, pagination state all live on the instance.
	 *  Per-row context-menu content is read from `table.options.meta.rowActions`. */
	table: DataTableInstance<TData>;
	/** The pointer, the focus, and `highlight.move` set the highlighted
	 *  row, keyed by `row.id` from the table's `getRowId`. */
	highlight?: HighlightCursor;
	/** Makes each row a destination. A real anchor lies over each linked
	 *  cell, so route preload, middle-click, cmd-click and "copy link
	 *  address" all work. The table must set `meta.rowTitle`, which names
	 *  the link. */
	rowLink?: RowLinkRenderer<TData> | undefined;
	loading?: boolean;
	skeletonRows?: number;
	/** Rendered when data is empty and not loading. */
	empty?: ReactNode;
	className?: string;
}

/**
 * Entity-agnostic data table renderer. Owns no state — sorting,
 * pagination, visibility, pinning all live on the
 * `DataTableInstance<TRow>` instance the caller passes in. Pair with
 * `useEntityTable` (URL-driven server-side lists),
 * `useRecordTable` (a short list inside a page), or a bare `useTable`
 * upstream.
 *
 * Alignment is declared via `column.meta.align` (left | right | center)
 * so column definitions carry their own presentation rules — no branchy
 * props on this component.
 *
 * A wide table scrolls inside its frame: the first column stays in
 * place, and the end edge fades while columns wait past it. On a phone,
 * each row is a two-line `PhoneRow` from the `list` slots of
 * `meta.fields`.
 */
function DataTable<TData extends RowData>({
	table,
	rowLink,
	highlight,
	loading = false,
	skeletonRows = 5,
	empty,
	className,
}: DataTableProps<TData>) {
	const rows = table.getRowModel().rows;
	const tableLink = tableRowLink(table, rowLink);
	const showEmpty = !loading && rows.length === 0 && empty !== undefined;
	const onRowPointerMove = usePointerHighlight(highlight);
	const isPhone = useIsMobile();

	if (showEmpty) {
		return <div data-slot="data-table-empty">{empty}</div>;
	}

	if (isPhone && !loading) {
		const fields = listFields(table);
		return (
			<div
				ref={highlight?.containerRef}
				data-slot="data-table"
				data-layout="phone"
				className={cn("w-full min-w-0 border-t", className)}
			>
				<RowMenus table={table} container={PhoneRowList}>
					{rows.map((row) => (
						<PhoneRow
							key={row.id}
							row={row}
							fields={fields}
							rowLink={rowLink}
							highlight={highlight}
							onPointerMove={onRowPointerMove}
							actions={rowControls(table, row)}
						/>
					))}
				</RowMenus>
			</div>
		);
	}

	// A column pinned at the end sits on the edge, so the edge stays sharp.
	const fadeEnd = table.getEndVisibleLeafColumns().length === 0;
	return (
		<div
			ref={highlight?.containerRef}
			data-slot="data-table"
			data-fade-end={fadeEnd || undefined}
			className={cn(
				// `min-w-0` keeps a wide table from pushing the flex layout
				// past the viewport. The fade goes on the container of
				// `Table`. A parent that scrolls the table in its place
				// reads `data-fade-end` to fade its own edge.
				"w-full min-w-0",
				fadeEnd && "**:data-[slot=table-container]:scroll-fade-x-end",
				"[&_tbody_tr]:border-border/50 [&_thead_tr]:border-border/60",
				className,
			)}
		>
			<RowMenus table={table} container={TableEl}>
				<TableHeader>
					{table.getHeaderGroups().map((headerGroup) => (
						<TableRow key={headerGroup.id} className="hover:bg-transparent">
							{headerGroup.headers.map((header) => (
								<DataTableHeadCell key={header.id} header={header} />
							))}
						</TableRow>
					))}
				</TableHeader>
				<TableBody>
					{loading
						? Array.from({ length: skeletonRows }).map((_, rowIndex) => (
								// oxlint-disable-next-line react/no-array-index-key -- a skeleton list has a fixed length and never reorders
								<TableRow key={rowIndex} className="hover:bg-transparent">
									{table.getVisibleLeafColumns().map((col) => {
										const skeletonHeight = col.columnDef.meta?.skeletonHeight;
										const skeletonWidth = col.columnDef.meta?.skeletonWidth;
										const skeletonStyle =
											skeletonHeight !== undefined ||
											skeletonWidth !== undefined
												? {
														height: skeletonHeight,
														width: skeletonWidth,
													}
												: undefined;
										return (
											<TableCell key={col.id}>
												<Skeleton
													className={cn(
														skeletonWidth === undefined && "w-full max-w-48",
														skeletonHeight === undefined && "h-5",
													)}
													style={skeletonStyle}
												/>
											</TableCell>
										);
									})}
								</TableRow>
							))
						: rows.map((row) => (
								<DataTableRow
									key={row.id}
									row={row}
									rowLink={tableLink}
									highlight={highlight}
									onPointerMove={onRowPointerMove}
								/>
							))}
				</TableBody>
			</RowMenus>
		</div>
	);
}

function DataTableHeadCell<TData extends RowData>({
	header,
}: {
	header: Header<DataTableFeatures, TData>;
}) {
	const sort = useColumnSort(header.column);
	const align = header.column.columnDef.meta?.align ?? "left";
	const headerClassName = header.column.columnDef.meta?.headerClassName;
	const { pinned, width } = resolvePin(header.column);
	return (
		<TableHead
			aria-sort={ariaSortOf(header.column, sort)}
			className={cn(
				textVariants({ size: "caption", tone: "muted", weight: "medium" }),
				"h-8",
				align === "right" && "text-right",
				align === "center" && "text-center",
				pinned !== false && PINNED_HEAD_CLASS,
				headerClassName,
			)}
			style={cellStyle(header.column, pinned, width)}
		>
			{header.isPlaceholder ? null : (
				<DataTableHeadContent header={header} sort={sort} />
			)}
		</TableHead>
	);
}

/**
 * The header renderer reads the sort from the column, which keeps its
 * identity when the sort changes. `sort` is a prop, so a sort change
 * renders the header again.
 */
function DataTableHeadContent<TData extends RowData>({
	header,
}: {
	header: Header<DataTableFeatures, TData>;
	sort: ColumnSortDirection;
}) {
	return flexRender(header.column.columnDef.header, header.getContext());
}

function ariaSortOf<TData extends RowData>(
	column: Column<DataTableFeatures, TData>,
	sort: ColumnSortDirection,
): "ascending" | "descending" | "none" | undefined {
	if (!column.getCanSort()) return undefined;
	if (sort === "asc") return "ascending";
	if (sort === "desc") return "descending";
	return "none";
}

function PhoneRowList({ className, ...props }: ComponentProps<"ul">) {
	return <ul className={cn("flex flex-col", className)} {...props} />;
}

export { DataTable };

function tableRowLink<TData extends RowData>(
	table: DataTableInstance<TData>,
	render: RowLinkRenderer<TData> | undefined,
): TableRowLink<TData> | undefined {
	if (render === undefined) return undefined;
	const title = table.options.meta?.rowTitle;
	if (!title) {
		throw new Error("A table with `rowLink` must set `meta.rowTitle`.");
	}
	return { render, title };
}
