import type { ComponentProps } from "react";
import type { IconLike } from "../icons/types";
import { textVariants } from "../lib/typography";
import { cn } from "../lib/utils";
import { TruncatedText } from "./truncated-text";

export interface IconValueProps extends Omit<
	ComponentProps<"div">,
	"children"
> {
	icon: IconLike;
	/** The string to render. Empty / `null` → `<NoValue />`. */
	text: string | null | undefined;
}

/**
 * A leading icon paired with the value that identifies a record — the
 * key of a project, the title of a task, the name of a contact. The
 * icon marks the entity kind and stays visible when the value is
 * missing, so a column of these keeps one vertical rhythm.
 *
 * The text clamps through {@link TruncatedText}, which keeps the full
 * string in the DOM and recovers it on hover.
 *
 * Distinct from {@link ValueLabel}, which pairs an icon with a label
 * inline in a pill or a dropdown row and never clamps.
 */
export function IconValue({
	icon: Icon,
	text,
	className,
	...props
}: IconValueProps) {
	return (
		<div
			data-slot="icon-value"
			className={cn("flex min-w-0 items-center gap-2", className)}
			{...props}
		>
			<Icon className="size-4 shrink-0 text-muted-foreground" />
			<TruncatedText
				text={text ?? undefined}
				className={textVariants({ size: "inherit", weight: "medium" })}
			/>
		</div>
	);
}
