import type { ComponentProps } from "react";
import { cn } from "../lib/utils";
import { NoValue } from "./no-value";

export interface TruncatedTextProps extends Omit<
	ComponentProps<"span">,
	"children"
> {
	/** The string to render. Empty / `null` / `undefined` → `<NoValue />`. */
	text: string | null | undefined;
}

/**
 * A single line of text clamped to its container with an ellipsis and
 * recoverable in full via the native `title` tooltip on hover. Empty /
 * `null` / `undefined` falls back to `<NoValue />`, so a cell never
 * renders a blank or a raw `""`.
 *
 * The full string stays in the DOM (the clip is visual only), so screen
 * readers read all of it — `title` is purely a sighted-hover affordance.
 * Distinct from {@link TruncatedLabels}, which collapses a *list* with a
 * `+N more` suffix; this clamps *one* string by width.
 *
 * In a flex / grid track the caller must allow the box to shrink with
 * `min-w-0` for the ellipsis to engage.
 */
export function TruncatedText({
	text,
	className,
	...props
}: TruncatedTextProps) {
	if (!text) return <NoValue className={className} {...props} />;
	return (
		<span className={cn("truncate", className)} title={text} {...props}>
			{text}
		</span>
	);
}
