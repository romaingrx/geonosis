import {
	Children,
	type ReactNode,
	type RefObject,
	useCallback,
	useRef,
} from "react";
import { cn } from "../../lib/utils";

export interface EntityListRowsProps {
	children: ReactNode;
	/** The name of a list without a heading. */
	"aria-label"?: string;
	/** The id of the heading that names the list. */
	"aria-labelledby"?: string;
	className?: string;
	/** The rows reach into the gutter by their padding, so their text keeps
	 *  the edge of the column and only the hover tint goes past it. The
	 *  rows have no divider, because a divider would go past it too. */
	bleed?: boolean;
	/** Past this many rows, the list scrolls inside the card. Half of the
	 *  next row shows under the bottom fade, so the reader sees that the
	 *  list goes on. The height comes from the rendered rows. */
	maxRows?: number;
}

/** The `<ul>` of {@link EntityListRow}s: the body of an
 *  {@link EntityListCard}, or of one group of a `DataList`. */
export function EntityListRows({
	children,
	"aria-label": label,
	"aria-labelledby": labelledBy,
	className,
	bleed = false,
	maxRows,
}: EntityListRowsProps) {
	const listRef = useRef<HTMLUListElement>(null);
	const list = (
		<ul
			ref={listRef}
			aria-label={label}
			aria-labelledby={labelledBy}
			className={cn(
				"flex flex-col",
				bleed && "-mx-4 [&>li]:border-b-0",
				className,
			)}
		>
			{children}
		</ul>
	);
	// oxlint-disable-next-line react/no-react-children -- the count of the rows decides about the scroll box before the first paint.
	if (maxRows === undefined || Children.toArray(children).length <= maxRows) {
		return list;
	}
	return (
		<RowsScroll maxRows={maxRows} listRef={listRef}>
			{list}
		</RowsScroll>
	);
}

interface RowsScrollProps {
	maxRows: number;
	listRef: RefObject<HTMLUListElement | null>;
	children: ReactNode;
}

// No `overscroll-contain`: at either end the scroll chains to the page, so
// a phone user who swipes past the last row is not trapped in the card.
// The scroll padding keeps a row that takes the focus clear of the fades.
function RowsScroll({ maxRows, listRef, children }: RowsScrollProps) {
	const capHeight = useCallback(
		(scroll: HTMLDivElement) => {
			const list = listRef.current;
			if (!list) {
				throw new Error("EntityListRows: the list is missing.");
			}
			const fit = () => {
				const next = list.children.item(maxRows)?.getBoundingClientRect();
				if (!next) {
					throw new Error("EntityListRows: the row past the cap is missing.");
				}
				const height =
					next.top + next.height / 2 - list.getBoundingClientRect().top;
				scroll.style.maxHeight = `${height}px`;
			};
			fit();
			// The list keeps its full height, so a row that changes height
			// resizes it. The capped container would not resize.
			const observer = new ResizeObserver(fit);
			observer.observe(list);
			return () => observer.disconnect();
		},
		[maxRows, listRef],
	);
	return (
		<div
			ref={capHeight}
			data-slot="entity-list-rows-scroll"
			className="scroll-fade-y scroll-py-(--scroll-fade-size) overflow-y-auto"
		>
			{children}
		</div>
	);
}
