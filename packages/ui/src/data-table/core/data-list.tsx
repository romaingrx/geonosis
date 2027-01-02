import type { Row, RowData } from "@tanstack/react-table";
import { type ComponentProps, type ReactNode, useId } from "react";
import { EntityListRows } from "../../components/entity-list-row";
import { ListGroup } from "../../components/list-group";
import { useIsMobile } from "../../hooks/use-mobile";
import { cn } from "../../lib/utils";
import { type HighlightCursor, usePointerHighlight } from "../highlight";
import { DataListRow, type ListField, listFields } from "./data-list-row";
import type { RowLinkRenderer } from "./data-table-row";
import { PhoneRow } from "./phone-row";
import { RowMenus, rowControls } from "./row-menus";
import type { DataTableFeatures } from "./table-features";
import type { DataTableInstance } from "./table-types";

export interface DataListGroup<TData> {
	/** Unique among the groups of the list. */
	id: string;
	title: ReactNode;
	/** A 16 px glyph before the title. */
	icon?: ReactNode;
	rows: ReadonlyArray<TData>;
	/** The rows of the group on every page. A page holds only part of the
	 *  rows, so omit it when the total is not known: the header then shows
	 *  no count. */
	count?: number;
	/** Defaults to open. */
	defaultOpen?: boolean;
	/** The id of the field that the header shows. The rows of the group
	 *  hide it. */
	field?: string;
}

type SplitRows<TData> = (
	rows: ReadonlyArray<TData>,
) => ReadonlyArray<DataListGroup<TData>>;

interface GroupedRows<TData> {
	/** Splits the rows of the page into groups. Each row must be in
	 *  exactly one group, or the list throws. The rows keep the order this
	 *  returns. */
	groups: SplitRows<TData>;
	label?: never;
}

interface FlatRows {
	groups?: never;
	/** The name of a list without groups. */
	label: string;
}

/** How a list shows its rows. */
export type DataListRows<TData> = GroupedRows<TData> | FlatRows;

interface DataListBaseProps<TData extends RowData> {
	/** The same instance a `DataTable` reads: the row model, the row ids,
	 *  and the row menu in `meta.rowActions`. */
	table: DataTableInstance<TData>;
	/** See `DataTable`'s `rowLink`. */
	rowLink?: RowLinkRenderer<TData>;
	/** See `DataTable`'s `highlight`. */
	highlight?: HighlightCursor;
	/** Rendered when the page has no rows. */
	empty?: ReactNode;
	className?: string;
}

export type DataListProps<TData extends RowData> = DataListBaseProps<TData> &
	DataListRows<TData>;

/**
 * The rows of a table instance as a list without column headers. With
 * `groups`, a collapsible header with the name and the count is over each.
 * Each row shows the `list` slots of `meta.fields`, so the view settings
 * that hide a column hide its value here too. The pointer, the focus,
 * and `highlight.move` set the highlighted row, as in `DataTable`. The
 * keys skip the rows of a closed group.
 */
export function DataList<TData extends RowData>({
	table,
	groups,
	label,
	rowLink,
	highlight,
	empty,
	className,
}: DataListProps<TData>) {
	const rows = table.getRowModel().rows;
	const onPointerMove = usePointerHighlight(highlight);
	const listId = useId();
	const ListRow = useIsMobile() ? PhoneRow : DataListRow;

	if (rows.length === 0 && empty !== undefined) {
		return (
			<div ref={highlight?.containerRef} data-slot="data-list-empty">
				{empty}
			</div>
		);
	}

	const shown = listFields(table);
	const rowsOf = (
		members: ReadonlyArray<TableRow<TData>>,
		fields: ReadonlyArray<ListField<TData>>,
	) =>
		members.map((row) => (
			<ListRow
				key={row.id}
				row={row}
				fields={fields}
				rowLink={rowLink}
				highlight={highlight}
				onPointerMove={onPointerMove}
				actions={rowControls(table, row)}
			/>
		));
	return (
		<div
			ref={highlight?.containerRef}
			data-slot="data-list"
			className={cn("w-full min-w-0", className)}
		>
			<RowMenus table={table} container={GroupStack}>
				{groups === undefined ? (
					<EntityListRows aria-label={label}>
						{rowsOf(rows, shown)}
					</EntityListRows>
				) : (
					groupRows(rows, groups).map(({ group, rows: members }) => (
						<ListGroup
							key={group.id}
							headingId={`${listId}-${group.id}`}
							icon={group.icon}
							title={group.title}
							count={group.count}
							defaultOpen={group.defaultOpen}
						>
							<EntityListRows aria-labelledby={`${listId}-${group.id}`}>
								{rowsOf(members, groupFields(shown, table, group))}
							</EntityListRows>
						</ListGroup>
					))
				)}
			</RowMenus>
		</div>
	);
}

function GroupStack({ className, ...props }: ComponentProps<"div">) {
	return <div className={cn("flex flex-col gap-2", className)} {...props} />;
}

type TableRow<TData extends RowData> = Row<DataTableFeatures, TData>;

/** The table rows of each group. A row in no group, or in two, would
 *  vanish from the list or show twice, so it throws. */
function groupRows<TData extends RowData>(
	rows: ReadonlyArray<TableRow<TData>>,
	groups: SplitRows<TData>,
): Array<{ group: DataListGroup<TData>; rows: TableRow<TData>[] }> {
	const rowOf = new Map(rows.map((row) => [row.original, row]));
	const placed = new Set<TData>();
	const result = groups(rows.map((row) => row.original)).map((group) => ({
		group,
		rows: group.rows.map((original) => {
			const row = rowOf.get(original);
			if (row === undefined) {
				throw new Error(
					`DataList: the group "${group.id}" holds a row that the table does not have.`,
				);
			}
			if (placed.has(original)) {
				throw new Error(
					`DataList: the row "${row.id}" is in two groups, the second is "${group.id}".`,
				);
			}
			placed.add(original);
			return row;
		}),
	}));
	const missing = rows.find((row) => !placed.has(row.original));
	if (missing !== undefined) {
		throw new Error(`DataList: the row "${missing.id}" is in no group.`);
	}
	return result;
}

/** The fields of the rows of `group`: all but the field its header shows.
 *  A group that names a field the list does not have throws. */
function groupFields<TData extends RowData>(
	shown: ReadonlyArray<ListField<TData>>,
	table: DataTableInstance<TData>,
	group: DataListGroup<TData>,
): ReadonlyArray<ListField<TData>> {
	const { field } = group;
	if (field === undefined) return shown;
	if (!table.options.meta?.fields?.some((spec) => spec.id === field)) {
		throw new Error(
			`DataList: the group "${group.id}" names the field "${field}", which the list does not have.`,
		);
	}
	return shown.filter((spec) => spec.id !== field);
}
