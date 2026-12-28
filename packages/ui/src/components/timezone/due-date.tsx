import {
	calendarDaysUntil,
	deadlineTone,
	formatDeadline,
} from "../../lib/calendar-day";
import type { DateInput } from "../../lib/date";
import { toneTextClass } from "../../lib/tone";
import { cn } from "../../lib/utils";
import { Time } from "./time";
import { useTimeFormat, useTimeZone } from "./timezone-provider";
import { useNow } from "./use-now";

export interface DueDateProps {
	date: DateInput;
	/** A closed item takes no tone. */
	done?: boolean;
	showTime?: boolean;
	/** Shows the absolute date on hover. Turn it off inside an element
	 *  that has its own tooltip. */
	tooltip?: boolean;
	className?: string;
}

/**
 * A due date as its calendar day: "today", "tomorrow", "in 3 days", and
 * the absolute date a week away or more. With `showTime`: "tomorrow,
 * 9:00 AM". A due date that passed earlier today shows its clock time
 * too: "today, 8:00 AM". An open item takes the `deadlineTone` of that
 * day, as the deadline picker does, and the danger tone once its instant
 * passed. A list that groups by due day then shows the day of the group.
 */
export function DueDate({
	date,
	done = false,
	showTime = false,
	tooltip = true,
	className,
}: DueDateProps) {
	const timeZone = useTimeZone();
	const timeFormat = useTimeFormat();
	const now = useNow();
	const instant = new Date(date);
	const days = calendarDaysUntil(instant, now, timeZone);
	const tone = done ? "neutral" : instant < now ? "danger" : deadlineTone(days);
	return (
		<Time
			date={date}
			tooltip={tooltip}
			data-slot="due-date"
			data-tone={tone}
			className={cn(
				"tabular-nums",
				className,
				tone !== "neutral" && toneTextClass(tone),
			)}
		>
			{formatDeadline(date, days, {
				now,
				showTime,
				timeZone,
				timeFormat,
			})}
		</Time>
	);
}
