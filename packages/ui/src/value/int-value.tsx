import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/utils";
import { type FormatIntOptions, formatInt } from "./format";
import { NoValue } from "./no-value";

export interface IntValueProps
	extends
		Omit<ComponentProps<"span">, "children" | "prefix">,
		Pick<FormatIntOptions, "grouping" | "unit"> {
	value: number | null | undefined;
	/** Optional muted inline decoration rendered before the value —
	 *  see {@link FloatValueProps.prefix}. Same composition rule. */
	prefix?: ReactNode;
}

/**
 * Render an integer value with optional unit suffix. `null`/`undefined`
 * render as `<NoValue />`. `tabular-nums` keeps columns aligned.
 */
export function IntValue({
	value,
	unit,
	grouping,
	prefix,
	className,
	...props
}: IntValueProps) {
	if (value == null) {
		return <NoValue className={className} {...props} />;
	}
	return (
		<span className={cn("tabular-nums", className)} {...props}>
			{prefix !== undefined && (
				<span className="mr-1 text-muted-foreground">{prefix}</span>
			)}
			{formatInt({ value, unit, grouping })}
		</span>
	);
}
