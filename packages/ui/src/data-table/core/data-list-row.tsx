import type { useRender } from "@base-ui/react/use-render";
import type { Row, RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import {
	EntityListRow,
	type EntityListRowProps,
	EntityListRowDetail,
	EntityListRowId,
	EntityListRowLeading,
	EntityListRowMeta,
	EntityListRowPrimary,
	EntityListRowTitle,
} from "../../components/entity-list-row";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value/no-value";
import {
	type HighlightCursor,
	type PointerHighlight,
	SelectionCheckbox,
	useHighlightItem,
} from "../highlight";
import type { RowLinkRenderer } from "./data-table-row";
import type { ListColumnWidth, ListFieldDef } from "./field-spec";
import type { DataTableFeatures } from "./table-features";
import type { DataTableInstance } from "./table-types";

const WIDTH = {
	4: "w-4",
	5: "w-5",
	9: "w-9",
	24: "w-24",
	28: "w-28",
	36: "w-36",
} as const satisfies Record<ListColumnWidth, string>;

const HIDE_BELOW = {
	sm: "max-sm:hidden",
	md: "max-md:hidden",
	lg: "max-lg:hidden",
} as const satisfies Record<
	NonNullable<ListFieldDef<never>["hideBelow"]>,
	string
>;

const JUSTIFY = {
	left: "justify-start",
	center: "justify-center",
	right: "justify-end",
} as const;

/** A field that a list row shows. */
export interface ListField<TData> {
	id: string;
	list: ListFieldDef<TData>;
}

/**
 * The fields of a list row, in the order of the specs of
 * `table.options.meta.fields`: each field with a `list` slot whose table
 * column is visible. The view settings hide a column, so they hide the
 * field in the list too. The title and a field without a column always
 * show. A table without fields throws; `buildColumns` checks the title.
 */
export function listFields<TData extends RowData>(
	table: DataTableInstance<TData>,
): ListField<TData>[] {
	const specs = table.options.meta?.fields;
	if (specs === undefined) {
		throw new Error("A list row needs the field specs in `meta.fields`.");
	}
	const visible = new Set(
		table.getVisibleLeafColumns().map((column) => column.id),
	);
	return specs.flatMap(({ id, table: column, list }) =>
		list === undefined ||
		(list.place !== "title" && column !== undefined && !visible.has(id))
			? []
			: [{ id, list }],
	);
}

/** The fields `ids` of `specs`, in the order of the specs, for a row
 *  that shows only some fields. A list row and a card row then place
 *  their fields alike. An id without a `list` slot throws. */
export function pickListFields<TData>(
	specs: ReadonlyArray<{ id: string; list?: ListFieldDef<TData> }>,
	ids: ReadonlySet<string>,
): ListField<TData>[] {
	const fields = specs.flatMap(({ id, list }) =>
		list !== undefined && ids.has(id) ? [{ id, list }] : [],
	);
	const missing = [...ids].filter(
		(id) => !fields.some((field) => field.id === id),
	);
	if (missing.length > 0) {
		throw new Error(`No \`list\` slot for the fields: ${missing.join(", ")}.`);
	}
	return fields;
}

/** The `render` of a list row: the row link of `record`, with the one
 *  tab stop of the row. */
export function listRowLink<TData extends RowData>(
	rowLink: RowLinkRenderer<TData> | undefined,
	record: TData,
): useRender.RenderProp | undefined {
	return (
		rowLink &&
		((props) =>
			rowLink(record, {
				className: props.className ?? "",
				tabIndex: 0,
				children: props.children,
			}))
	);
}

export interface DataListRowProps<TData extends RowData> {
	row: Row<DataTableFeatures, TData>;
	fields: ReadonlyArray<ListField<TData>>;
	rowLink: RowLinkRenderer<TData> | undefined;
	highlight: HighlightCursor | undefined;
	onPointerMove: PointerHighlight | undefined;
	/** The trigger of the row menu, or `undefined` for a row without
	 *  actions. */
	actions: ReactNode;
}

/** One row of a `DataList`, built from the `list` slots of its fields. */
export function DataListRow<TData extends RowData>({
	row,
	fields,
	rowLink,
	highlight,
	onPointerMove,
	actions,
}: DataListRowProps<TData>) {
	const itemProps = useHighlightItem(highlight, row.id, onPointerMove);
	return (
		<ListFieldRow
			record={row.original}
			fields={fields}
			size="list"
			render={listRowLink(rowLink, row.original)}
			itemProps={itemProps}
			actions={actions}
			gutter={
				highlight?.selection && (
					<SelectionCheckbox
						selection={highlight.selection}
						id={row.id}
						selected={itemProps["data-selected"] === true}
						title={row.table.options.meta?.rowTitle?.(row.original)}
					/>
				)
			}
		/>
	);
}

export interface FieldRowProps<TData> extends Pick<
	EntityListRowProps,
	"size" | "render" | "itemProps" | "actions" | "gutter"
> {
	record: TData;
	fields: ReadonlyArray<ListField<TData>>;
}

/** One record as a row, built from the `list` slots of `fields`. A `list` row
 *  has one line. Another row puts the `detail` on a second line. */
export function ListFieldRow<TData>({
	record,
	fields,
	size,
	render,
	itemProps,
	actions,
	gutter,
}: FieldRowProps<TData>) {
	const cells = (place: ListFieldDef<TData>["place"]) =>
		fields
			.filter((field) => field.list.place === place)
			.map((field) => (
				<ListCell
					key={field.id}
					list={field.list}
					value={field.list.render(record)}
				/>
			));
	return (
		<EntityListRow
			size={size}
			render={render}
			itemProps={itemProps}
			actions={actions}
			gutter={gutter}
		>
			{cells("id")}
			{cells("leading")}
			{size === "list" ? (
				<EntityListRowPrimary>
					{cells("title")}
					{cells("after-title")}
					{cells("detail")}
				</EntityListRowPrimary>
			) : (
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<EntityListRowPrimary className="flex-none">
						{cells("title")}
						{cells("after-title")}
					</EntityListRowPrimary>
					{cells("detail")}
				</span>
			)}
			{cells("meta")}
		</EntityListRow>
	);
}

interface ListCellProps<TData> {
	list: ListFieldDef<TData>;
	value: ReactNode;
}

function ListCell<TData>({ list, value }: ListCellProps<TData>) {
	const hide = list.hideBelow && HIDE_BELOW[list.hideBelow];
	const shown = value ?? <NoValue />;
	switch (list.place) {
		case "id":
			return <EntityListRowId className={hide}>{shown}</EntityListRowId>;
		case "leading":
			return (
				<EntityListRowLeading
					className={cn(list.width !== undefined && WIDTH[list.width], hide)}
				>
					{shown}
				</EntityListRowLeading>
			);
		case "title":
			return <EntityListRowTitle className={hide}>{shown}</EntityListRowTitle>;
		case "detail":
			return (
				<EntityListRowDetail className={hide}>{shown}</EntityListRowDetail>
			);
		case "after-title":
			return value == null ? null : (
				<span className={cn("shrink-0", hide)}>{value}</span>
			);
		case "meta":
			return (
				<EntityListRowMeta
					className={cn(
						"flex items-center",
						list.width !== undefined && WIDTH[list.width],
						list.align !== undefined && JUSTIFY[list.align],
						hide,
					)}
				>
					{shown}
				</EntityListRowMeta>
			);
		default:
			return list satisfies never;
	}
}
