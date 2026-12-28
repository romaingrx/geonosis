import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

export interface FilterReadoutItem {
	key: string;
	label: ReactNode;
	/** Includes the operator phrasing, e.g. "is any of 3 statuses". */
	value: ReactNode;
}

export interface FilterReadoutProps {
	items: ReadonlyArray<FilterReadoutItem>;
	/** Chips spelled out before collapsing the rest into "+N more". */
	max?: number;
	className?: string;
}

const DEFAULT_MAX = 4;

/**
 * Read-only compact filter summary — tiny `label | value` segmented
 * chips sized for a `<TooltipContent>` (view-tab hover readouts).
 * Text-only by design; interactive pills are `<ActiveFilters>`.
 */
export function FilterReadout({
	items,
	max = DEFAULT_MAX,
	className,
}: FilterReadoutProps) {
	if (items.length === 0) return null;
	const visible = items.slice(0, max);
	const hidden = items.length - visible.length;
	return (
		<div
			data-slot="filter-readout"
			className={cn(
				textVariants({ size: "caption" }),
				"flex flex-wrap items-center gap-1",
				className,
			)}
		>
			{visible.map((item) => (
				<span
					key={item.key}
					data-slot="filter-readout-item"
					className="inline-flex max-w-full items-center gap-1 rounded-sm bg-muted/60 px-1.5 py-0.5"
				>
					<span className="truncate text-muted-foreground">{item.label}</span>
					<span aria-hidden="true" className="w-px self-stretch bg-border" />
					<span className="truncate text-foreground">{item.value}</span>
				</span>
			))}
			{hidden > 0 && (
				<span
					data-slot="filter-readout-more"
					className="rounded-sm bg-muted/60 px-1.5 py-0.5 text-muted-foreground"
				>
					{t`+${hidden} more`}
				</span>
			)}
		</div>
	);
}
