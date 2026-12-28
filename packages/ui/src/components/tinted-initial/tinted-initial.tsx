import type { ComponentProps } from "react";
import { tagToneFromSeed, toneSurfaceClass } from "../../lib/tone";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

const SIZE_CLASS = {
	sm: cn(
		textVariants({ size: "caption", weight: "semibold" }),
		"size-7 rounded-md",
	),
	md: cn(textVariants({ weight: "semibold" }), "size-9 rounded-lg"),
	lg: cn(
		textVariants({ size: "title", weight: "semibold" }),
		"size-11 rounded-xl",
	),
	xl: cn(
		textVariants({ size: "display", weight: "semibold" }),
		"size-14 rounded-2xl",
	),
} as const;

type TintedInitialSize = keyof typeof SIZE_CLASS;

interface TintedInitialProps extends Omit<ComponentProps<"div">, "children"> {
	/** Stable id seeding the tint palette. Same seed → same color. */
	seed: string;
	/** Source string for the initial glyph — typically the entity name.
	 *  `null`, empty, or whitespace-only renders the unnamed sentinel. */
	name: string | null;
	size?: TintedInitialSize;
	/**
	 * - `tinted` (default) — the seeded hue. For the singular identity
	 *   anchor on a detail header.
	 * - `neutral` — monochrome. For dense list rows, where a repeated
	 *   hue lottery would read as (false) semantics.
	 */
	variant?: "tinted" | "neutral";
}

const UNNAMED_SENTINEL = "·";

/** The mark of a record that is not a person, such as a project or an
 *  office: a tinted square and the first letter of the name. A person
 *  takes a `PersonAvatar`. */
export function TintedInitial({
	seed,
	name,
	size = "lg",
	variant = "tinted",
	className,
	...rest
}: TintedInitialProps) {
	const initial = name?.trim().at(0)?.toUpperCase() ?? UNNAMED_SENTINEL;
	const paint =
		variant === "tinted"
			? toneSurfaceClass(tagToneFromSeed(seed))
			: "bg-muted text-muted-foreground";
	return (
		<div
			data-slot="tinted-initial"
			data-variant={variant}
			className={cn(
				"flex shrink-0 items-center justify-center",
				"ring-1 ring-black/5 ring-inset dark:ring-white/5",
				SIZE_CLASS[size],
				paint,
				className,
			)}
			aria-hidden
			{...rest}
		>
			{initial}
		</div>
	);
}
