import { t } from "@lingui/core/macro";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";
import { formatBool } from "./format";
import { NoValue } from "./no-value";

export interface BoolValueProps extends Omit<
	ComponentProps<"span">,
	"children"
> {
	value: boolean | null | undefined;
	/**
	 * Visual register:
	 *
	 * - `"glyph"` (default) — `✓` / `−`. Dense, column-friendly. The
	 *   falsy glyph aligns with `<NoValue />` so mixed columns stay
	 *   visually flush.
	 * - `"text"` — `Yes` / `No`. Sparse, chip-friendly. Used by filter
	 *   pills where each value sits in its own labeled context and
	 *   readability beats compactness.
	 *
	 * Both variants flow through `formatBool` for the glyph case so
	 * the cell renderer stays the single source of truth on the
	 * symbol; the text case is local because the wording ("Yes" /
	 * "No") is the same one the boolean panel itself surfaces.
	 */
	variant?: "glyph" | "text";
}

/**
 * Render a boolean. `null`/`undefined` render as `<NoValue />`; the
 * falsy case ("−" in glyph mode) and missing case both visually sit
 * at the same baseline so columns stay aligned regardless of which
 * row carries which state.
 */
export function BoolValue({
	value,
	variant = "glyph",
	className,
	...props
}: BoolValueProps) {
	if (value == null) {
		return <NoValue className={className} {...props} />;
	}
	if (variant === "text") {
		return (
			<span className={className} {...props}>
				{value ? t`Yes` : t`No`}
			</span>
		);
	}
	return (
		<span
			className={cn(
				value ? "text-foreground" : "text-muted-foreground",
				className,
			)}
			{...props}
		>
			{formatBool(value)}
		</span>
	);
}
