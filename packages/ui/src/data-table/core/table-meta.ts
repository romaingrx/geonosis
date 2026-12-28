import type { RowData, TableFeatures } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { EntityFieldSpec } from "./field-spec";

/**
 * TanStack declares `TableMeta` as an empty interface. The per-table
 * `tableMeta` slot cannot carry these members, because the shared feature
 * set does not know the row shape of a consumer. So these members keep
 * the ambient merge, generic over each consumer's `TData`. Consumers
 * that write `meta` must keep this file in their program; importing the
 * `data-table` public surface is what carries it.
 */
declare module "@tanstack/react-table" {
	interface TableMeta<TFeatures extends TableFeatures, TData extends RowData> {
		/** The actions of one row. `<DataTable>` renders them in its
		 *  context menu and in the dropdown of `rowActionsColumn`. */
		rowActions?: (row: TData) => ReactNode;
		/** The main action of one row, as a button that stands before the
		 *  trigger of its menu. A cell renders again only when its row
		 *  changes, so a button that shows other state, such as a pending
		 *  write, must be a component that reads that state. */
		rowButton?: (row: TData) => ReactNode;
		/** The name of one row: the name of its row link, and the heading
		 *  of its phone menu sheet. */
		rowTitle?: (row: TData) => string;
		/** The field specs of the columns. A `DataList` row and a phone
		 *  row show their `list` slots. */
		fields?: ReadonlyArray<EntityFieldSpec<TData, string>>;
	}
}
