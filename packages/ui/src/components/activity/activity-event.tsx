import { type ReactNode, useState } from "react";
import type { DateInput } from "../../lib/date";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import { ShowMoreButton } from "../show-more";
import { TimelineItem } from "../timeline";
import { Time } from "../timezone";

/** Event text is muted; `<strong>` lifts the actor and the object. */
const LIFT_STRONG = "[&_strong]:font-medium [&_strong]:text-foreground";

const SENTENCE = cn(
	textVariants({ tone: "muted", leading: "row" }),
	"min-w-0 flex-1 text-pretty wrap-break-word",
	LIFT_STRONG,
);

/** A text that a person wrote starts and ends on the edge of its box,
 *  whatever its first and last blocks are. */
const WRITTEN_TEXT = cn(
	textVariants({ leading: "prose" }),
	"min-w-0 text-pretty wrap-break-word **:first:mt-0 **:last:mb-0",
);

const TIME = cn(
	textVariants({ size: "caption", tone: "muted", leading: "row" }),
	"shrink-0",
);

/** The controls of a note show on hover or focus, and while their menu
 *  is open. A touch screen has no hover, so they always show there. */
const NOTE_ACTIONS = cn(
	"-my-1 flex shrink-0 items-center opacity-0 transition-opacity",
	"group-focus-within/timeline-item:opacity-100 group-hover/timeline-item:opacity-100",
	"has-aria-expanded:opacity-100 pointer-coarse:opacity-100",
);

/** The one line of an event that opens on more. */
const TRIGGER = cn(
	SENTENCE,
	"-mx-1 flex cursor-pointer items-start gap-1 rounded-md px-1 text-left outline-none",
	"transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
);

function EventLine({
	time,
	children,
}: {
	time: DateInput;
	children: ReactNode;
}) {
	return (
		<div className="flex min-w-0 items-start gap-3 py-2">
			{children}
			<Time date={time} format="compact" className={TIME} />
		</div>
	);
}

function TriggerLabel({ summary }: { summary: ReactNode }) {
	return (
		<>
			<span className="min-w-0 flex-1">{summary}</span>
			<CollapsibleChevron className="mt-0.5" />
		</>
	);
}

interface ActivityEventProps {
	bullet: ReactNode;
	time: DateInput;
	/** One sentence: the actor, the verb, and the object. */
	children: ReactNode;
	className?: string;
}

/** One line for a system event or an action of a person. */
export function ActivityEvent({
	bullet,
	time,
	children,
	className,
}: ActivityEventProps) {
	return (
		<TimelineItem
			bullet={bullet}
			data-slot="activity-event"
			className={className}
		>
			<EventLine time={time}>
				<p className={SENTENCE}>{children}</p>
			</EventLine>
		</TimelineItem>
	);
}

interface ActivityNoteProps {
	bullet: ReactNode;
	time: DateInput;
	/** The line above the block: who wrote it. */
	header: ReactNode;
	/** Controls before the time, such as a menu trigger. The time stays
	 *  in the column of the times of the other events. */
	actions?: ReactNode;
	/** The text that a person wrote. Without one there is only the line above. */
	children: ReactNode;
}

/** Text that a person wrote, as a full block. */
export function ActivityNote({
	bullet,
	time,
	header,
	actions,
	children,
}: ActivityNoteProps) {
	return (
		<TimelineItem bullet={bullet} data-slot="activity-note">
			<div className="flex min-w-0 flex-col gap-1.5 py-2">
				<div className="flex min-w-0 items-start gap-3">
					<p className={SENTENCE}>{header}</p>
					{actions ? <div className={NOTE_ACTIONS}>{actions}</div> : null}
					<Time date={time} format="compact" className={TIME} />
				</div>
				{children ? (
					<div
						className={cn(
							WRITTEN_TEXT,
							"rounded-lg border bg-card px-3 py-2.5 text-card-foreground",
						)}
					>
						{children}
					</div>
				) : null}
			</div>
		</TimelineItem>
	);
}

interface ActivityDisclosureProps {
	bullet: ReactNode;
	time: DateInput;
	/** The one line that the reader sees while the event is closed. */
	summary: ReactNode;
	/** The rows of the event: {@link ActivityDetailRow} items. */
	children: ReactNode;
}

/** One line that opens on the parts of the event: the messages of a
 *  thread, the steps of a run. */
export function ActivityDisclosure({
	bullet,
	time,
	summary,
	children,
}: ActivityDisclosureProps) {
	return (
		<TimelineItem bullet={bullet} data-slot="activity-disclosure">
			<Collapsible>
				<EventLine time={time}>
					<CollapsibleTrigger className={TRIGGER}>
						<TriggerLabel summary={summary} />
					</CollapsibleTrigger>
				</EventLine>
				<CollapsibleContent>
					<ul className="mb-2 flex flex-col overflow-hidden rounded-lg border bg-card">
						{children}
					</ul>
				</CollapsibleContent>
			</Collapsible>
		</TimelineItem>
	);
}

interface ActivityFoldProps {
	bullet: ReactNode;
	/** The time of the last event of the run. */
	time: DateInput;
	/** The one line that stands for the run, such as "Sophie made 4
	 *  changes". */
	summary: ReactNode;
	/** The events of the run: timeline items, which show under the line
	 *  once the reader opens it. */
	children: ReactNode;
}

/** One line that stands for a run of events, until the reader opens it. */
export function ActivityFold({
	bullet,
	time,
	summary,
	children,
}: ActivityFoldProps) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<TimelineItem bullet={bullet} data-slot="activity-fold">
				<EventLine time={time}>
					<button
						type="button"
						aria-expanded={open}
						onClick={() => setOpen((current) => !current)}
						className={TRIGGER}
					>
						<TriggerLabel summary={summary} />
					</button>
				</EventLine>
			</TimelineItem>
			{open ? children : null}
		</>
	);
}

interface ActivityDetailRowProps {
	/** A 16 px icon or mark before the text. */
	leading?: ReactNode;
	children: ReactNode;
	/** Muted values at the end of the row: a status, a time. */
	meta?: ReactNode;
}

/** One 36 px row inside an {@link ActivityDisclosure}. */
export function ActivityDetailRow({
	leading,
	children,
	meta,
}: ActivityDetailRowProps) {
	return (
		<li
			data-slot="activity-detail-row"
			className={cn(
				textVariants({ tone: "muted", leading: "row" }),
				"flex min-h-9 min-w-0 items-center gap-2 border-b px-3 py-2 last:border-b-0",
				LIFT_STRONG,
			)}
		>
			{leading}
			<span className="min-w-0 flex-1 truncate">{children}</span>
			{meta ? (
				<span
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"flex shrink-0 items-center gap-2",
					)}
				>
					{meta}
				</span>
			) : null}
		</li>
	);
}

interface ActivityDetailTextProps {
	/** The muted line above the text, such as "Before". */
	label: ReactNode;
	/** A text on several lines. */
	children: ReactNode;
}

/** A text on several lines inside an {@link ActivityDisclosure}: one side
 *  of a change to a long text. */
export function ActivityDetailText({
	label,
	children,
}: ActivityDetailTextProps) {
	return (
		<li
			data-slot="activity-detail-text"
			className="flex min-w-0 flex-col gap-1 border-b px-3 py-2 last:border-b-0"
		>
			<span className={textVariants({ size: "caption", tone: "muted" })}>
				{label}
			</span>
			<div className={WRITTEN_TEXT}>{children}</div>
		</li>
	);
}

interface ActivityGapProps {
	/** The label of the button, with the count of hidden events. */
	children: ReactNode;
	onShow: () => void;
}

/** Stands for the events that the timeline does not show yet. */
export function ActivityGap({ children, onShow }: ActivityGapProps) {
	return (
		<TimelineItem
			data-slot="activity-gap"
			bullet={<span className="size-1.5 rounded-full bg-muted-foreground/60" />}
		>
			<div className="py-0.5">
				<ShowMoreButton expanded={false} onToggle={onShow}>
					{children}
				</ShowMoreButton>
			</div>
		</TimelineItem>
	);
}
