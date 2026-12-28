"use client";

import type { ComponentProps } from "react";
import { type CalendarDay, dayOf, daysBetween } from "../../lib/calendar-day";
import { formatIsoDateLabel, formatRelativeDay } from "../../lib/date";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { useTimeZone } from "./timezone-provider";
import { useNowValue } from "./use-now";

interface RelativeDayProps extends Omit<
	ComponentProps<"time">,
	"dateTime" | "children"
> {
	day: CalendarDay;
}

/**
 * A calendar day from today in the app time zone: "yesterday", "in 3
 * days", "2 months ago". The tooltip shows the day. `<Time>` is for
 * instants and would shift the day by zone.
 */
export function RelativeDay({ day, ...rest }: RelativeDayProps) {
	const timeZone = useTimeZone();
	const today = useNowValue((now) => dayOf(now, timeZone));
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<time data-slot="relative-day" dateTime={day} {...rest}>
						{formatRelativeDay(daysBetween(today, day))}
					</time>
				}
			/>
			<TooltipContent>{formatIsoDateLabel(day)}</TooltipContent>
		</Tooltip>
	);
}
