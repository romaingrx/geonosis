import { t } from "@lingui/core/macro";
import { type ComponentProps, Fragment, type ReactNode } from "react";
import type { IconLike } from "../icons/types";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { NO_VALUE } from "./no-value";
import { DEFAULT_TRUNCATE_INLINE } from "./truncated-labels";

export interface ValueLabelProps extends Omit<
	ComponentProps<"span">,
	"children"
> {
	icon?: IconLike;
	iconClassName?: string;
	/** Override the icon size — defaults to `size-3.5` (14px) which
	 * works for filter dropdown rows, active-filter pills, and dense
	 * detail-panel rows. Pass `"size-3"` for chip-tight contexts or
	 * `"size-4"` when sitting alongside `text-sm`+ labels. */
	iconSize?: string;
	children: ReactNode;
}

/**
 * Inline icon + label pairing — the canonical "this is a value with
 * an icon" primitive. Use anywhere a filter option's
 * `{icon, label}` pair needs to render side-by-side:
 *
 *   • filter-dropdown option rows (icon + label inside `ComboboxListItem`)
 *   • field-picker rows (icon + label of the filter field)
 *   • active-filter pill value segment (icon + selected option label)
 *   • detail-panel rows where a value carries a leading icon
 *
 * Keeps gap, alignment, and icon size consistent across every
 * surface — the same option reads the same whether it's in a
 * dropdown, an active filter pill, or a detail row.
 *
 * **Color flows through `currentColor`.** Self-colored icons (the
 * status family, kind icons wrapped via `withToneColor`) keep their
 * baked-in semantic tone; neutral icons inherit the parent text
 * color. Pass `iconClassName` only as an explicit override for the
 * rare case where you want to force a different tone (e.g. an active
 * row's `text-foreground` highlight).
 *
 * NOT for chip surfaces (Badge and the status chips) —
 * those handle their own icon + label layout via Badge's
 * `[&>svg]:size-3` rule. ValueLabel is for cases where the parent
 * doesn't supply that wrapping.
 */
export function ValueLabel({
	icon: Icon,
	iconClassName,
	iconSize = "size-3.5",
	className,
	children,
	...props
}: ValueLabelProps) {
	return (
		<span
			data-slot="value-label"
			className={cn("inline-flex items-center gap-1.5", className)}
			{...props}
		>
			{Icon && <Icon className={cn(iconSize, "shrink-0", iconClassName)} />}
			{children}
		</span>
	);
}

export interface ValueLabelEntry {
	label: string;
	icon?: IconLike;
	iconClassName?: string;
}

export interface TruncatedValueLabelsProps {
	items: ReadonlyArray<ValueLabelEntry>;
	/** Items shown inline before the `+N more` suffix kicks in.
	 * Defaults to {@link DEFAULT_TRUNCATE_INLINE}. */
	max?: number;
	/** Joiner between inline items. Defaults to `", "`. */
	separator?: string;
	/** Rendered when `items` is empty. Defaults to `<NoValue />`. */
	emptyFallback?: ReactNode;
}

/**
 * Multi-value variant of {@link ValueLabel} with a `+N more` overflow
 * tail. Use in active-filter pills and applied-filter chips when a
 * field can hold multiple values that each carry their own icon.
 *
 *     <TruncatedValueLabels
 *       items={[
 *         { label: "Done", icon: DoneStatusIcon, iconClassName: "text-muted-foreground" },
 *         { label: "Failed", icon: FailedStatusIcon, iconClassName: "text-destructive" },
 *       ]}
 *     />
 *     // → [✓ Done], [✕ Failed]
 */
export function TruncatedValueLabels({
	items,
	max = DEFAULT_TRUNCATE_INLINE,
	separator = ", ",
	emptyFallback = NO_VALUE,
}: TruncatedValueLabelsProps) {
	if (items.length === 0) return emptyFallback;
	const visible = items.slice(0, max);
	const overflow = items.length > max ? items.length - max : 0;
	return (
		<span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
			{visible.map((item, index) => (
				<Fragment key={item.label}>
					<ValueLabel icon={item.icon} iconClassName={item.iconClassName}>
						{item.label}
					</ValueLabel>
					{index < visible.length - 1 && (
						<span aria-hidden="true" className="text-muted-foreground">
							{separator.trim()}
						</span>
					)}
				</Fragment>
			))}
			{overflow > 0 && (
				<span
					className={textVariants({ size: "caption", tone: "muted" })}
				>{t`+${overflow} more`}</span>
			)}
		</span>
	);
}
