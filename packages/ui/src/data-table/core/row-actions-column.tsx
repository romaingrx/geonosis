import { t } from "@lingui/core/macro";
import type { RowData } from "@tanstack/react-table";
import { rowControls } from "./row-menus";
import type { DataTableColumnDef } from "./table-types";

export const ROW_ACTIONS_COLUMN_ID = "_rowActions";

/** The trailing column with the button and the `⋯` trigger of each row. */
export function rowActionsColumn<
	TData extends RowData,
>(): DataTableColumnDef<TData> {
	return {
		id: ROW_ACTIONS_COLUMN_ID,
		header: () => <span className="sr-only">{t`Actions`}</span>,
		meta: { align: "right", rowLink: false, truncate: false },
		cell: ({ row, table }) => rowControls(table, row) ?? null,
	};
}
