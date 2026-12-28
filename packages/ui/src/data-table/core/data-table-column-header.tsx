import { t } from "@lingui/core/macro";
import type { Column, RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import {
	ChevronDownIcon,
	HideColumnIcon,
	PinIcon,
	SortAscIcon,
	SortDescIcon,
	SortIcon,
	UnpinIcon,
} from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "../../ui/dropdown-menu";
import type { DataTableFeatures } from "./table-features";
import { type ColumnSortDirection, useColumnSort } from "./use-column-sort";

interface DataTableColumnHeaderProps<TData extends RowData, TValue> {
	column: Column<DataTableFeatures, TData, TValue>;
	title: ReactNode;
	/** Plain-string label used for `aria-label` on the trigger button.
	 *  Falls back to extracting text from ``title`` when omitted, but
	 *  rich titles (e.g. metric column with a unit subtitle) need an
	 *  explicit label so screen readers announce "Score options" rather
	 *  than "this column options". */
	ariaLabel?: string;
	align?: "left" | "right" | "center";
	className?: string;
	/** Extra content rendered at the top of the dropdown, above
	 *  Sort/Pin/Hide. Opaque node — metric columns pass a description +
	 *  version block so clicking the header explains what the column
	 *  measures. Its presence alone makes the header interactive even
	 *  when sort/pin/hide are all unavailable. */
	info?: ReactNode;
}

/**
 * Column-header cell for `DataTable`.
 *
 * The whole header is a single dropdown trigger — clicking anywhere on
 * the title opens the menu with sort / pin / hide actions:
 *
 *   ```
 *   Sort by  →  Ascending / Descending / Clear
 *   Pin      →  Left / Right / Unpin
 *   Hide column
 *   ```
 *
 * The active sort direction stays visible on the header text via the
 * trailing arrow indicator, so users can read the current state at a
 * glance. Headers with no available actions (no sort, no pin, no
 * hide) render as a plain non-interactive label.
 */
function DataTableColumnHeader<TData extends RowData, TValue>({
	column,
	title,
	ariaLabel,
	align = "left",
	className,
	info,
}: DataTableColumnHeaderProps<TData, TValue>) {
	const sort = useColumnSort(column);
	const canSort = column.getCanSort();
	const canPin = column.getCanPin();
	const canHide = column.getCanHide();
	const hasActions = canSort || canPin || canHide;
	const hasMenu = hasActions || info != null;
	const sorted = sort !== false;

	if (!hasMenu) {
		return <PlainHeader align={align} className={className} title={title} />;
	}

	const columnLabel = ariaLabel ?? labelFromTitle(title);
	const triggerLabel = t`${columnLabel} options`;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<button
						type="button"
						data-slot="data-table-column-header"
						data-sorted={sorted ? sort : undefined}
						aria-label={triggerLabel}
						className={cn(
							// Negative `-ml-1` lets the trigger overlap the cell
							// padding so the hover background sits flush with the
							// cell edge. Hover is a quiet 30% muted tint matching
							// the row stripe.
							"group/column-header -ml-1 inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-left transition-colors",
							textVariants({ size: "inherit", weight: "medium" }),
							"hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
							"data-popup-open:bg-muted/40",
							sorted && "text-foreground",
							align === "right" && "ml-auto",
							align === "center" && "mx-auto",
							className,
						)}
					/>
				}
			>
				<span className="truncate">{title}</span>
				{sorted && <SortIndicator sort={sort} />}
				<ChevronDownIcon
					className={cn(
						"size-3 transition-colors",
						// Resting chevron is dim but visible — Linear shows
						// the affordance instead of relying on hover
						// archaeology.
						"text-muted-foreground/40",
						"group-hover/column-header:text-muted-foreground/70",
						"group-data-popup-open/column-header:text-muted-foreground",
					)}
					aria-hidden="true"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent align={align === "right" ? "end" : "start"}>
				<HeaderMenuItems column={column} sort={sort} info={info} />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function PlainHeader({
	align,
	className,
	title,
}: {
	align: "left" | "right" | "center";
	className?: string;
	title: ReactNode;
}) {
	return (
		<div
			className={cn(
				"truncate",
				align === "right" && "text-right",
				align === "center" && "text-center",
				className,
			)}
		>
			{title}
		</div>
	);
}

function SortIndicator({ sort }: { sort: "asc" | "desc" }) {
	const Icon = sort === "asc" ? SortAscIcon : SortDescIcon;
	return (
		<Icon className="size-3 text-muted-foreground/80" aria-hidden="true" />
	);
}

function HeaderMenuItems<TData extends RowData, TValue>({
	column,
	sort,
	info,
}: {
	column: Column<DataTableFeatures, TData, TValue>;
	sort: ColumnSortDirection;
	info?: ReactNode;
}) {
	const canSort = column.getCanSort();
	const canPin = column.getCanPin();
	const canHide = column.getCanHide();
	const hasActions = canSort || canPin || canHide;
	const actions = (
		<>
			{canSort && <SortSubMenu column={column} sort={sort} />}
			{canPin && <PinSubMenu column={column} />}
			{canHide && (
				<>
					{(canSort || canPin) && <DropdownMenuSeparator />}
					<DropdownMenuItem onClick={() => column.toggleVisibility(false)}>
						<HideColumnIcon />
						{t`Hide column`}
					</DropdownMenuItem>
				</>
			)}
		</>
	);
	if (info == null) return actions;
	return (
		<DropdownMenuGroup>
			<DropdownMenuLabel
				className={cn(
					textVariants({ size: "inherit", weight: "normal" }),
					"max-w-64",
				)}
			>
				{info}
			</DropdownMenuLabel>
			{hasActions && <DropdownMenuSeparator />}
			{actions}
		</DropdownMenuGroup>
	);
}

function SortSubMenu<TData extends RowData, TValue>({
	column,
	sort,
}: {
	column: Column<DataTableFeatures, TData, TValue>;
	sort: ColumnSortDirection;
}) {
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<SortIcon />
				{t`Sort by`}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent>
				<DropdownMenuRadioGroup
					value={sort === false ? null : sort}
					onValueChange={(next: "asc" | "desc") =>
						column.toggleSorting(next === "desc")
					}
				>
					<DropdownMenuRadioItem value="asc">
						<SortAscIcon />
						{t`Ascending`}
					</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="desc">
						<SortDescIcon />
						{t`Descending`}
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				{sort !== false && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem inset onClick={() => column.clearSorting()}>
							{t`Clear`}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}

function PinSubMenu<TData extends RowData, TValue>({
	column,
}: {
	column: Column<DataTableFeatures, TData, TValue>;
}) {
	const pinned = column.getIsPinned();
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<PinIcon />
				{t`Pin`}
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent>
				<DropdownMenuRadioGroup
					value={pinned === false ? null : pinned}
					onValueChange={(next: "start" | "end") => column.pin(next)}
				>
					<DropdownMenuRadioItem value="start">
						<PinIcon />
						{t`Left`}
					</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="end">
						<PinIcon />
						{t`Right`}
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				{pinned !== false && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem inset onClick={() => column.pin(false)}>
							<UnpinIcon />
							{t`Unpin`}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}

/** Best-effort string extraction for the trigger aria-label. Falls
 *  back to "this column" when the title is a complex node. */
function labelFromTitle(title: ReactNode): string {
	if (typeof title === "string") return title;
	if (typeof title === "number") return String(title);
	return t`this column`;
}

export { DataTableColumnHeader };
