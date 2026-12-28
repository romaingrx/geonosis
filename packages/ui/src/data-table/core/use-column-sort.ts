import { useSelector } from "@tanstack/react-store";
import type { Column, RowData, SortingState } from "@tanstack/react-table";
import type { DataTableFeatures } from "./table-features";

export type ColumnSortDirection = false | "asc" | "desc";

function sortDirectionOf(
	sorting: SortingState,
	columnId: string,
): ColumnSortDirection {
	const entry = sorting.find((sort) => sort.id === columnId);
	if (!entry) return false;
	return entry.desc ? "desc" : "asc";
}

/**
 * Subscribes the caller to this column's slice of `table.atoms.sorting`
 * only, so a header re-renders on its own sort change and on nothing
 * else the table state carries.
 */
export function useColumnSort<TData extends RowData, TValue>(
	column: Column<DataTableFeatures, TData, TValue>,
): ColumnSortDirection {
	return useSelector(column.table.atoms.sorting, (sorting) =>
		sortDirectionOf(sorting, column.id),
	);
}
