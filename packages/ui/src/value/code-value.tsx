import type { ComponentProps } from "react";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { NoValue } from "./no-value";

export interface CodeValueProps extends Omit<
	ComponentProps<"code">,
	"children"
> {
	value: string | null | undefined;
}

/**
 * Render a machine identifier — a run reference, an API-key prefix, a
 * VAT number, a key. Monospaced and slightly loosened so an opaque
 * string stays scannable character by character, on a semantic `<code>`
 * element. Empty / `null` / `undefined` render as `<NoValue />`.
 *
 * Emphasis stays a caller concern (`className="text-muted-foreground"`):
 * whether an identifier is the row's identity or its metadata is a
 * per-surface decision, and the primitive owns only what never varies.
 */
export function CodeValue({ value, className, ...props }: CodeValueProps) {
	if (!value) return <NoValue className={className} />;
	return (
		<code
			data-slot="code-value"
			className={cn(
				textVariants({ size: "caption" }),
				"font-mono tracking-wider",
				className,
			)}
			{...props}
		>
			{value}
		</code>
	);
}
