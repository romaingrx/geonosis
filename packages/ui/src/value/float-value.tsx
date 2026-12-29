import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/utils";
import { type FormatFloatOptions, formatFloat } from "./format";
import { NoValue } from "./no-value";

export interface FloatValueProps
	extends
		Omit<ComponentProps<"span">, "children" | "prefix">,
		Pick<FormatFloatOptions, "decimals" | "unit"> {
	value: number | null | undefined;
	/** Optional muted inline decoration rendered before the value —
	 *  typically an operator or relation glyph (`≥`, `≤`, `=`).
	 *  Lives inside the same `tabular-nums` span so kerning stays
	 *  tight. Used by filter pills to compose `≥ 0.5 kg` without
	 *  reaching for a raw `<span>` wrapper. */
	prefix?: ReactNode;
}

/**
 * Render a numeric float value with consistent precision and an
 * optional unit suffix. `null`/`undefined` render as `<NoValue />` so
 * callers don't have to special-case missing data — the column lines
 * up regardless.
 *
 * `tabular-nums` keeps digits aligned across rows in dense tables.
 */
export function FloatValue({
	value,
	decimals,
	unit,
	prefix,
	className,
	...props
}: FloatValueProps) {
	if (value == null) {
		return <NoValue className={className} {...props} />;
	}
	return (
		<span className={cn("tabular-nums", className)} {...props}>
			{prefix !== undefined && (
				<span className="mr-1 text-muted-foreground">{prefix}</span>
			)}
			{formatFloat({ value, decimals, unit })}
		</span>
	);
}
