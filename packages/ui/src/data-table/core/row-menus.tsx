import type { Row, RowData, Table } from "@tanstack/react-table";
import type { ComponentType, ReactElement, ReactNode } from "react";
import {
	hasMenuItems,
	ItemMenus,
	ItemMenuTrigger,
} from "../../components/action-menu";
import type { DataTableFeatures } from "./table-features";
import type { DataTableInstance } from "./table-types";

export interface RowMenusProps<TData extends RowData> {
	/** Its `meta.rowActions` and `meta.rowTitle` give the menu of a row. */
	table: DataTableInstance<TData>;
	/** The element that holds the rows. A right-click inside it opens the
	 *  context menu of the row under the pointer, so it must pass its props
	 *  on to its root element. */
	container: ComponentType<{ children?: ReactNode }>;
	children: ReactNode;
}

/** The dropdown and the context menu of the rows of a table, read from
 *  `meta.rowActions`. Without row actions, only the container renders. */
export function RowMenus<TData extends RowData>({
	table,
	container: Container,
	children,
}: RowMenusProps<TData>) {
	const { rowActions, rowTitle } = table.options.meta ?? {};
	if (!rowActions) return <Container>{children}</Container>;
	if (!rowTitle) {
		throw new Error("A table with `rowActions` must set `rowTitle` too.");
	}
	return (
		<ItemMenus
			items={table.getRowModel().rows}
			getId={(row) => row.id}
			actions={(row) => rowActions(row.original)}
			title={(row) => rowTitle(row.original)}
			contextMenu={{ trigger: <Container />, idAttribute: "data-row-id" }}
		>
			{children}
		</ItemMenus>
	);
}

/** The controls at the end of a row: its button, and the `⋯` trigger of
 *  its menu. `undefined` for a row without actions. Render it inside
 *  `RowMenus`. */
export function rowControls<TData extends RowData>(
	table: Table<DataTableFeatures, TData>,
	row: Row<DataTableFeatures, TData>,
): ReactElement | undefined {
	const { rowActions, rowButton } = table.options.meta ?? {};
	const button = rowButton?.(row.original) ?? null;
	const hasMenu = hasMenuItems(rowActions?.(row.original));
	if (button === null && !hasMenu) return undefined;
	return (
		<div className="flex items-center justify-end gap-1">
			{button}
			{hasMenu && <ItemMenuTrigger id={row.id} />}
		</div>
	);
}
