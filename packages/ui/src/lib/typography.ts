import { cva, type VariantProps } from "class-variance-authority";

// The type scale. The recipes in this
// file are the only place that names a font size or a line height: the
// `composition/no-raw-typography` rule reports a size or a `leading-*`
// class anywhere else.

const TONE = {
	default: "",
	muted: "text-muted-foreground",
} as const;

export type Tone = keyof typeof TONE;

export const headingVariants = cva("", {
	variants: {
		size: {
			page: "text-page font-semibold",
			section: "text-title font-semibold",
			group: "text-sm font-semibold",
			label: "text-xs font-medium",
		},
		tone: TONE,
	},
});

export type HeadingSize = NonNullable<
	VariantProps<typeof headingVariants>["size"]
>;

export const textVariants = cva("", {
	variants: {
		size: {
			display: "text-figure",
			title: "text-title",
			body: "text-sm",
			caption: "text-xs",
			inherit: "",
		},
		tone: TONE,
		weight: {
			normal: "font-normal",
			medium: "font-medium",
			semibold: "font-semibold",
		},
		tabular: {
			true: "tabular-nums",
			false: "",
		},
		/** Without it, the line height of the size applies. */
		leading: {
			/** 20 px: a 36 px row with `py-2` centres one line on a 24 px
			 *  marker or a 20 px icon. */
			row: "leading-5",
			/** A label of two stacked lines in a fixed-height row. */
			tight: "leading-tight",
			/** A glyph block with no line box: a date leaf, a key figure. */
			none: "leading-none",
			/** Prose that a person wrote, several lines long. */
			prose: "leading-normal",
		},
	},
	defaultVariants: { size: "body" },
});

export type TextVariantProps = VariantProps<typeof textVariants>;

/** Add to the class list of an editable field. iOS Safari zooms into a
 *  focused field with text under 16 px, so a field shows 16 px below the `md`
 *  breakpoint. */
export const fieldTextClass = "max-md:text-base";

/** The look of a link or a trigger inside a line of text: no color of its
 *  own, an underline on hover, and a ring on keyboard focus. */
export const inlineLinkClass =
	"min-w-0 rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** A text that a person wrote starts and ends on the edge of its box,
 *  whatever its first and last blocks are. */
export const writtenTextClass = `${textVariants({ leading: "prose" })} min-w-0 text-pretty wrap-break-word **:first:mt-0 **:last:mb-0`;
