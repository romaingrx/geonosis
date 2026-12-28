import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

/**
 * Em-dash placeholder for an empty / null / not-yet-set value. Used
 * everywhere a cell, pill, or detail field needs a visible "no value"
 * marker. Centralizing the glyph + styling here means one place to
 * tune (color, opacity, alternate glyph for compact contexts) and
 * grep-able semantics — `<NoValue />` reads as intent, `"—"` reads as
 * a typo.
 *
 * Default rendering is a `<span>` with `text-muted-foreground` and
 * `aria-hidden="true"` so screen readers don't announce "em dash" —
 * the absence of value is conveyed by the surrounding context (a
 * cell with no other content, a label without a value pill, etc.).
 *
 * `label` replaces the dash with a text that screen readers read, such
 * as a prompt to set the value where no label names the field.
 */
export function NoValue({
	label,
	className,
	...props
}: Omit<ComponentProps<"span">, "children"> & { label?: string }) {
	return (
		<span
			aria-hidden={label === undefined ? "true" : undefined}
			className={cn("text-muted-foreground", className)}
			{...props}
		>
			{label ?? "—"}
		</span>
	);
}

/** The default of a prop that falls back to `<NoValue />`. */
export const NO_VALUE = <NoValue />;
