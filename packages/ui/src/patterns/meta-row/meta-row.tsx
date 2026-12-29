import { useRender } from "@base-ui/react/use-render";
import { Children, type ComponentProps, type ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

export interface MetaRowProps extends Omit<ComponentProps<"div">, "children"> {
	/**
	 * Items to render, with a middle dot between two visible items. Pass
	 * `false` / `null` to omit an item cleanly (handy for conditional
	 * metadata like `started_at`).
	 */
	children: ReactNode;
	/** Wrap the items onto more lines. Without it, the row stays on one
	 *  line and its items must truncate. */
	wrap?: boolean;
	/** Render the row as this element instead of a `div`: a `span` inside
	 *  a button or a link, which take phrasing content only. */
	render?: useRender.RenderProp;
}

const ITEM = "flex min-w-0 items-center gap-2";
const FIRST_ITEM = `${ITEM} ml-3`;

/**
 * Inline metadata row: `id · status · duration · user · time ago`. A row
 * without a visible item renders nothing.
 *
 * Each item after the first starts with its dot, and the first starts with
 * a margin of the same width. The inner row moves left by that width and
 * the row clips it, so an item that starts a line after a wrap shows no
 * dot. The clip starts 4 px outside the row, so it does not cut the focus
 * ring of an item.
 */
export function MetaRow({
	children,
	wrap = true,
	render,
	className,
	...props
}: MetaRowProps) {
	// oxlint-disable-next-line react/no-react-children -- the row draws a dot between the children that show.
	const items = Children.toArray(children).filter(Boolean);
	const row = useRender({
		defaultTagName: "div",
		render,
		props: {
			...props,
			"data-slot": "meta-row",
			className: cn(
				textVariants({ tone: "muted" }),
				"-mx-1 flex min-w-0 overflow-x-clip px-1",
				className,
			),
			children: (
				<span
					className={cn(
						"-ml-3 flex min-w-0 items-center gap-x-2 gap-y-1",
						wrap && "flex-wrap",
					)}
				>
					{items.map((item, index) => (
						// oxlint-disable-next-line react/no-array-index-key -- a text child has no key, and Children.toArray keys each element child
						<span key={index} className={index === 0 ? FIRST_ITEM : ITEM}>
							{index > 0 && (
								<span
									aria-hidden="true"
									className="w-1 shrink-0 text-center select-none"
								>
									·
								</span>
							)}
							{item}
						</span>
					))}
				</span>
			),
		},
	});
	return items.length === 0 ? null : row;
}
