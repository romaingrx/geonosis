import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

export interface TableRowsSkeletonProps {
	/** Number of skeleton rows to render. Default `8`. */
	rows?: number;
	/** Number of columns. Drives how many skeleton bars per row. */
	columns: number;
	/**
	 * Row height — matched against the loaded table's `<TableCell>`
	 * intrinsic row height. The DataTable's default data row is ~`h-10`;
	 * pass `"h-10"` here for parity. Custom rows (denser action menus,
	 * taller media cells) override.
	 */
	rowClassName?: string;
	/** Width of each skeleton bar inside a cell. Tailwind utility. */
	barClassName?: string;
	className?: string;
}

/**
 * Table-shaped pending placeholder. Renders `rows` rows of `columns`
 * skeleton bars, each row at `rowClassName` height so the swap to the
 * real `<DataTable>` doesn't change row height.
 *
 * Domain-free — pages pass column counts and dimensions. The matching
 * loaded shape is owned by `<DataTable>` upstream.
 */
export function TableRowsSkeleton({
	rows = 8,
	columns,
	rowClassName = "h-10",
	barClassName = "h-4 w-full max-w-[12rem]",
	className,
}: TableRowsSkeletonProps) {
	return (
		<div
			data-slot="table-rows-skeleton"
			className={cn("flex flex-col", className)}
		>
			{Array.from({ length: rows }).map((_row, rowIndex) => (
				<div
					// oxlint-disable-next-line react/no-array-index-key -- a skeleton list has a fixed length and never reorders
					key={rowIndex}
					className={cn(
						"flex items-center gap-3 border-b border-border/50 px-2",
						rowClassName,
					)}
				>
					{Array.from({ length: columns }).map((_cell, colIndex) => (
						// oxlint-disable-next-line react/no-array-index-key -- a skeleton list has a fixed length and never reorders
						<Skeleton key={colIndex} className={cn("flex-1", barClassName)} />
					))}
				</div>
			))}
		</div>
	);
}
