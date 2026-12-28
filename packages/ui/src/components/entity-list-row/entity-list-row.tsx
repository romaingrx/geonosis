import { useRender } from "@base-ui/react/use-render";
import type { ComponentProps, ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Text } from "../text";

const ROW_SIZE = {
	card: "gap-2.5 px-4 py-2.5",
	list: cn(textVariants(), "h-9 gap-3 px-4"),
	phone: cn(textVariants(), "min-h-14 gap-3 px-3 py-2"),
} as const;

const HOVER = "transition-colors hover:bg-muted/40";

/** The class of a row whose main control stretches over it. */
export const ENTITY_LIST_ROW_STRETCHED = cn(
	HOVER,
	"relative has-focus-visible:bg-muted/40",
);

/** Only an interactive row earns the hover tint. */
const ROW_INTERACTION = {
	none: "",
	link: cn(
		HOVER,
		"w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
	),
	stretched: ENTITY_LIST_ROW_STRETCHED,
} as const;

/** The `after` area of the control that a `stretched` row stretches: it
 *  covers the row, so a click anywhere on the row reaches the control. */
export const ENTITY_LIST_ROW_OVERLAY =
	"cursor-pointer outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";

/** The class of the main control of a `stretched` row. */
export const ENTITY_LIST_ROW_CONTROL = cn(
	ENTITY_LIST_ROW_OVERLAY,
	"flex min-w-0 flex-1 items-center gap-2.5 text-left",
);

export interface EntityListRowProps {
	/**
	 * Render the row as this element instead of a `div` — the seam for a
	 * router `<Link>` this package cannot import.
	 */
	render?: useRender.RenderProp;
	/** `card` is a bordered row inside an {@link EntityListCard}. `list` is
	 *  a 36 px row of a main list, with no divider. `phone` is the
	 *  two-line row of a list on a phone, with a divider. */
	size?: keyof typeof ROW_SIZE;
	/** `link` is the default with `render`, and `none` without it.
	 *  `stretched` is a row whose main control stretches over it with an
	 *  `after:absolute after:inset-0` area. */
	interaction?: keyof typeof ROW_INTERACTION;
	/** Props of the `<li>`, such as the id and the state that a list
	 *  highlight reads. */
	itemProps?: ComponentProps<"li">;
	/** Controls beside the row element, such as a menu trigger. A control
	 *  inside the link of the row would be invalid HTML. */
	actions?: ReactNode;
	/** A control in the gutter before the row, such as the selection
	 *  checkbox of a list. It positions itself in the gutter. */
	gutter?: ReactNode;
	children: ReactNode;
	className?: string;
}

/**
 * One row of an {@link EntityListRows} stack: the hover tint,
 * the highlight, and the horizontal slot layout. A `card` row sits in an
 * {@link EntityListCard} and takes a divider. A `list` row sits in a
 * group of a `DataList`. Compose the content from
 * {@link EntityListRowPrimary}, {@link EntityListRowTitle} and
 * {@link EntityListRowMeta}.
 */
export function EntityListRow({
	render,
	size = "card",
	interaction = render ? "link" : "none",
	itemProps,
	actions,
	gutter,
	children,
	className,
}: EntityListRowProps) {
	const row = useRender({
		defaultTagName: "div",
		render,
		props: {
			className: cn(
				"flex min-w-0 items-center",
				ROW_SIZE[size],
				ROW_INTERACTION[interaction],
				gutter !== undefined && "pl-9",
				actions !== undefined && "flex-1",
				className,
			),
			children,
		},
	});
	return (
		<li
			data-slot="entity-list-row"
			data-size={size}
			{...itemProps}
			className={cn(
				"group/row data-selected:bg-muted data-[state=highlighted]:bg-muted",
				size !== "list" && "border-b last:border-b-0",
				gutter !== undefined && "relative",
				actions !== undefined && "flex min-w-0 items-center",
				itemProps?.className,
			)}
		>
			{gutter}
			{row}
			{actions !== undefined && (
				<div className="flex shrink-0 items-center pr-2">{actions}</div>
			)}
		</li>
	);
}

/** The identifier of the record in a fixed-width column, so the titles of
 *  a list share one left edge. The `ch` width follows the mono face of a
 *  `CodeValue`: 17ch holds 15 characters and their `tracking-wider`. */
export function EntityListRowId({
	children,
	className,
}: EntityListRowSlotProps) {
	return (
		<Text
			as="span"
			size="caption"
			tone="muted"
			className={cn("w-[17ch] shrink-0 truncate font-mono", className)}
		>
			{children}
		</Text>
	);
}

export interface EntityListRowSlotProps {
	children: ReactNode;
	className?: string;
}

/**
 * Fixed-width housing for the row's leading anchor (dot, initial,
 * date leaf) so titles share one left edge across mixed panels.
 */
export function EntityListRowLeading({
	children,
	className,
}: EntityListRowSlotProps) {
	return (
		<span
			className={cn("flex w-9 shrink-0 items-center justify-center", className)}
		>
			{children}
		</span>
	);
}

/** The free space of the row, after the fixed columns. It holds the
 *  {@link EntityListRowTitle} and its trailing leaves, such as a key.
 *  Each leaf sets its own type. */
export function EntityListRowPrimary({
	children,
	className,
}: EntityListRowSlotProps) {
	return (
		<span
			data-slot="entity-list-row-primary"
			className={cn(
				"flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden",
				className,
			)}
		>
			{children}
		</span>
	);
}

interface EntityListRowTitleProps extends EntityListRowSlotProps {
	/** `normal` marks a row that the reader has already seen. */
	weight?: "medium" | "normal";
}

/** The title of the row. */
export function EntityListRowTitle({
	children,
	className,
	weight = "medium",
}: EntityListRowTitleProps) {
	return (
		<Text
			as="span"
			weight={weight}
			className={cn("min-w-0 truncate", className)}
		>
			{children}
		</Text>
	);
}

/** What the record belongs to, such as the issue of a run. Beside the title,
 *  it truncates before the title. */
export function EntityListRowDetail({
	children,
	className,
}: EntityListRowSlotProps) {
	return (
		<Text
			as="span"
			size="caption"
			tone="muted"
			className={cn("min-w-0 shrink-999 truncate", className)}
		>
			{children}
		</Text>
	);
}

/** Muted supporting values in a fixed column: a status, a timestamp, an
 *  avatar. */
export function EntityListRowMeta({
	children,
	className,
}: EntityListRowSlotProps) {
	return (
		<span
			data-slot="entity-list-row-meta"
			className={cn(
				textVariants({ size: "caption", tone: "muted" }),
				"shrink-0",
				className,
			)}
		>
			{children}
		</span>
	);
}
