import type { ComponentProps } from "react";
import { type Tone, toneDotClass } from "../../lib/tone";
import { cn } from "../../lib/utils";

interface StatusDotBaseProps extends Omit<
	ComponentProps<"span">,
	"children" | "role" | "aria-label" | "aria-hidden"
> {
	tone: Tone;
	/** Animates a pulse — for "running" / "in-flight" states. */
	pulse?: boolean;
	size?: "sm" | "md";
}

export type StatusDotProps = StatusDotBaseProps &
	(
		| {
				/** The state that the dot shows; also shown as `title`. */
				label: string;
				decorative?: false;
		  }
		| {
				label?: never;
				/** Hides the dot from assistive technology, because the text
				 *  beside it already gives the state. */
				decorative: true;
		  }
	);

/** Solid tone-tinted circle indicating lifecycle state inline with a label. */
export function StatusDot({
	tone,
	pulse = false,
	size = "md",
	label,
	decorative = false,
	className,
	...props
}: StatusDotProps) {
	return (
		<span
			role={decorative ? undefined : "img"}
			aria-label={label}
			aria-hidden={decorative || undefined}
			title={label}
			data-slot="status-dot"
			data-tone={tone}
			className={cn(
				"inline-block shrink-0 rounded-full",
				size === "sm" ? "size-1.5" : "size-2",
				toneDotClass(tone),
				pulse && "animate-pulse",
				className,
			)}
			{...props}
		/>
	);
}
