import {
	type ComponentProps,
	createContext,
	type ReactNode,
	useContext,
} from "react";
import { cn } from "../../lib/utils";

const FocusedItem = createContext(false);

/** Marks the timeline item inside it while `active`, such as the event
 *  that a link opens. The item scrolls into view and shows a highlight,
 *  which fades when `active` turns false. The highlight extends 8 px
 *  past the sides of the item, as far as the `py-2` of the content. */
export function TimelineFocus({
	active,
	children,
}: {
	active: boolean;
	children: ReactNode;
}) {
	return <FocusedItem.Provider value={active}>{children}</FocusedItem.Provider>;
}

const scrollIntoView = (item: HTMLLIElement | null) =>
	item?.scrollIntoView({ block: "center" });

type TimelineProps = ComponentProps<"ol">;

/** A vertical sequence of events on one rail. */
export function Timeline({ className, ...props }: TimelineProps) {
	return (
		<ol
			data-slot="timeline"
			className={cn("flex flex-col", className)}
			{...props}
		/>
	);
}

export interface TimelineItemProps extends ComponentProps<"li"> {
	/** The 24 px marker on the rail. Assistive technology skips it, so the
	 *  content must name the event and its actor. */
	bullet: ReactNode;
}

/**
 * One event on the rail. The rail stops at the first and the last item of
 * the list. With a one-line content of `py-2` and the `row` line height,
 * the item is 36 px high and the text centres on the bullet.
 */
export function TimelineItem({
	bullet,
	children,
	className,
	...props
}: TimelineItemProps) {
	const focused = useContext(FocusedItem);
	return (
		<li
			ref={focused ? scrollIntoView : undefined}
			data-slot="timeline-item"
			data-focused={focused || undefined}
			className={cn(
				"group/timeline-item relative isolate flex gap-3",
				"before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-lg before:transition-colors before:duration-400",
				"data-focused:before:bg-foreground/10",
				className,
			)}
			{...props}
		>
			<div
				aria-hidden="true"
				className="flex w-6 shrink-0 flex-col items-center"
			>
				<span className="h-1.5 w-px bg-border group-first/timeline-item:bg-transparent" />
				<span className="flex size-6 shrink-0 items-center justify-center">
					{bullet}
				</span>
				<span className="w-px flex-1 bg-border group-last/timeline-item:bg-transparent" />
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				<FocusedItem.Provider value={false}>{children}</FocusedItem.Provider>
			</div>
		</li>
	);
}
