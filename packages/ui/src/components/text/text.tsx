import type { ComponentProps, ElementType } from "react";
import { type TextVariantProps, textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

/** The elements that hold one run of text. A box that lays out other
 *  blocks is a plain element with `textVariants` in its class list. */
type TextElement = "p" | "span" | "div" | "dd" | "dt" | "code" | "output";

export type TextProps<Tag extends TextElement = TextElement> =
	Tag extends TextElement
		? { as: Tag } & ComponentProps<Tag> & TextVariantProps
		: never;

/** One run of text on the type scale. */
export function Text({
	as,
	size,
	tone,
	weight,
	tabular,
	leading,
	className,
	...props
}: TextProps) {
	// TypeScript cannot relate the props of a union of elements to one of
	// them; `TextProps` already pairs each `as` with its props.
	const Tag = as as ElementType;
	return (
		<Tag
			data-slot="text"
			{...props}
			className={cn(
				textVariants({ size, tone, weight, tabular, leading }),
				className,
			)}
		/>
	);
}
