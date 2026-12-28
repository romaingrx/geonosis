import type { ComponentProps } from "react";
import { dayToDate } from "../../lib/calendar-day";
import { formatAbsoluteTime, clockTimeOfIso } from "../../lib/date";
import { DateValue } from "../../value/date-value";
import { useTimeFormat } from "./timezone-provider";

export interface LocalDateTimeProps extends Omit<
	ComponentProps<"time">,
	"children" | "dateTime"
> {
	/** Calendar day as `YYYY-MM-DD`. */
	date: string;
	/** Wall-clock time as `HH:MM` or `HH:MM:SS`. `null` shows the day only. */
	time: string | null;
}

/**
 * A day and a time on the clock of the place where something happened.
 * No time zone moves it: the label is computed in UTC,
 * which has no daylight-saving gap. `<Time>` is for instants.
 */
export function LocalDateTime({ date, time, ...props }: LocalDateTimeProps) {
	const timeFormat = useTimeFormat();
	if (time === null) return <DateValue value={date} {...props} />;
	const clock = clockTimeOfIso(time);
	const instant = utcInstant(dayToDate(date), clock.hour, clock.minute);
	return (
		<time data-slot="local-date-time" dateTime={`${date}T${time}`} {...props}>
			{formatAbsoluteTime(instant, {
				showTime: true,
				timeZone: "UTC",
				timeFormat,
			})}
		</time>
	);
}

function utcInstant(day: Date, hour: number, minute: number): Date {
	return new Date(
		Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute),
	);
}
