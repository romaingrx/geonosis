import type { ColumnDef, ReactTable, RowData } from "@tanstack/react-table";
import type { DataTableFeatures } from "./table-features";

/**
 * The column-definition type every Geonosis table surface speaks. One row
 * parameter per call site; TanStack's features and value parameters stay
 * an implementation detail of this package.
 */
export type DataTableColumnDef<TRow extends RowData> = ColumnDef<
	DataTableFeatures,
	TRow
>;

/**
 * A React table instance built with {@link DataTableFeatures} over
 * `TRow`. Binds the hook's return type so render code can read
 * `table.state` and mount `table.Subscribe`.
 */
export type DataTableInstance<TRow extends RowData> = ReactTable<
	DataTableFeatures,
	TRow
>;
