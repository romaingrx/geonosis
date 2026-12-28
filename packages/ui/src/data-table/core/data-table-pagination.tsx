import { t } from "@lingui/core/macro";
import type { PaginationState, RowData } from "@tanstack/react-table";
import { memo } from "react";
import { Text } from "../../components/text";
import { ChevronLeftIcon, ChevronRightIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import type { DataTableInstance } from "./table-types";
import type { TriggerTooltip } from "./trigger-tooltip";

interface DataTablePaginationProps<TData extends RowData> {
	/** Same TanStack instance the surrounding `<DataTable>` consumes.
	 *  Pagination state lives on the table; this component subscribes to
	 *  `table.atoms.pagination`, reads `table.options.rowCount`, and
	 *  delegates next/prev to `table.setPageIndex()`. */
	table: DataTableInstance<TData>;
	className?: string;
	/** Plural resource name for the "N <resource>" count, e.g. "runs". */
	resourceLabel?: string;
	/** Must keep its identity across renders: the bar is memoized. */
	tooltips?: PaginationTooltips;
}

export interface PaginationTooltips {
	previous: TriggerTooltip;
	next: TriggerTooltip;
}

/**
 * Paginator bar bound to a TanStack `Table` instance. Subscribes to the
 * pagination slice alone, so a sort or visibility change upstream
 * leaves the bar untouched. Renders nothing when the dataset fits on a
 * single page, or when its total is not known yet. A page past the end,
 * such as an old link, keeps the bar as the way back. Pair with `manualPagination: true` + `rowCount` so the page count is derived from the
 * server total rather than the visible page slice.
 */
function DataTablePagination<TData extends RowData>({
	table,
	resourceLabel,
	className,
	tooltips,
}: DataTablePaginationProps<TData>) {
	return (
		<table.Subscribe source={table.atoms.pagination}>
			{(pagination: PaginationState) => (
				<PaginationBar
					pageIndex={pagination.pageIndex}
					pageSize={pagination.pageSize}
					total={table.options.rowCount}
					resourceLabel={resourceLabel}
					className={className}
					tooltips={tooltips}
					onPageIndexChange={table.setPageIndex}
				/>
			)}
		</table.Subscribe>
	);
}

interface PaginationBarProps {
	pageIndex: number;
	pageSize: number;
	total: number | undefined;
	resourceLabel: string | undefined;
	className: string | undefined;
	tooltips: PaginationTooltips | undefined;
	onPageIndexChange: (pageIndex: number) => void;
}

const noTooltip: TriggerTooltip = (trigger) => trigger;

// Every prop is a primitive or a table method that keeps its identity
// for the life of the instance, so the memo boundary holds across the
// parent's re-renders on sort, filter, and visibility changes.
const PaginationBar = memo(function PaginationBar({
	pageIndex,
	pageSize,
	total,
	resourceLabel,
	className,
	tooltips,
	onPageIndexChange,
}: PaginationBarProps) {
	if (total === undefined) return null;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = pageIndex + 1;
	if (totalPages === 1 && page === 1) return null;

	const isPastEnd = page > totalPages;
	const from = pageIndex * pageSize + 1;
	const to = Math.min(page * pageSize, total);
	// The caller's entity label stays an ICU placeholder so the
	// sentence structure ("1–25 of 103 runs") translates as one
	// message regardless of the label.
	const label = resourceLabel ?? t`items`;
	const summary = isPastEnd
		? t`Page ${page} is empty (${total} ${label})`
		: t`${from}–${to} of ${total} ${label}`;

	return (
		<div
			className={cn(
				textVariants({ tone: "muted" }),
				"flex items-center justify-between gap-4 pt-3",
				className,
			)}
			data-slot="data-table-pagination"
		>
			<span>{summary}</span>
			<div className="flex items-center gap-1">
				{(tooltips?.previous ?? noTooltip)(
					<Button
						variant="ghost"
						size="icon"
						aria-label={t`Previous page`}
						onClick={() =>
							onPageIndexChange(isPastEnd ? totalPages - 1 : pageIndex - 1)
						}
						disabled={page <= 1}
					>
						<ChevronLeftIcon className="size-4" />
					</Button>,
				)}
				{!isPastEnd && (
					<Text as="span" size="caption" tabular className="px-2">
						{page} / {totalPages}
					</Text>
				)}
				{(tooltips?.next ?? noTooltip)(
					<Button
						variant="ghost"
						size="icon"
						aria-label={t`Next page`}
						onClick={() => onPageIndexChange(pageIndex + 1)}
						disabled={page >= totalPages}
					>
						<ChevronRightIcon className="size-4" />
					</Button>,
				)}
			</div>
		</div>
	);
});

export { DataTablePagination };
