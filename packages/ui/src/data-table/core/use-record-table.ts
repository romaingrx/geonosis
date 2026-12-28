import { type RowData, useTable } from "@tanstack/react-table";
import { type ReactNode, useMemo } from "react";
import { buildColumns, type EntityFieldSpec } from "./field-spec";
import { rowActionsColumn } from "./row-actions-column";
import { dataTableFeatures } from "./table-features";
import type { DataTableInstance } from "./table-types";

interface UseRecordTableArgs<TRow extends RowData> {
	/** Give a stable list: a new one builds the columns again. */
	specs: ReadonlyArray<EntityFieldSpec<TRow>>;
	records: ReadonlyArray<TRow>;
	/** See `meta.rowTitle`, `meta.rowActions` and `meta.rowButton`. */
	rowTitle: (row: TRow) => string;
	rowActions?: (row: TRow) => ReactNode;
	rowButton?: (row: TRow) => ReactNode;
}

/**
 * The table of a short list inside a page: `<DataTable>` shows its columns,
 * and its rows on a phone. It has no sort, no pages, and no column menu.
 * The `useEntityTable` of the app is for a list page.
 */
export function useRecordTable<TRow extends RowData & { id: string }>({
	specs,
	records,
	rowTitle,
	rowActions,
	rowButton,
}: UseRecordTableArgs<TRow>): DataTableInstance<TRow> {
	const hasControls = rowActions !== undefined || rowButton !== undefined;
	const { fields, columns } = useMemo(() => {
		const built = buildColumns({ specs });
		return hasControls
			? { ...built, columns: [...built.columns, rowActionsColumn<TRow>()] }
			: built;
	}, [specs, hasControls]);
	return useTable<typeof dataTableFeatures, TRow>({
		features: dataTableFeatures,
		data: records,
		columns,
		enableHiding: false,
		enableColumnPinning: false,
		getRowId: (row) => row.id,
		meta: { fields, rowTitle, rowActions, rowButton },
	});
}
