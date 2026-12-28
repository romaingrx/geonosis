import {
	type CalendarDay,
	daysBetween,
	deadlineTone,
	formatDeadlineDay,
} from "../../lib/calendar-day";
import { formatIsoDateLabel } from "../../lib/date";
import type { Tone } from "../../lib/tone";

/**
 * What a date means to the user. It sets the trigger text and the
 * calendar caption:
 * - `deadline`: work is due. The trigger is relative and colored.
 * - `event`: a planned moment, such as a release.
 * - `record`: a past fact, such as the start of a run.
 */
export type DateIntent = "deadline" | "event" | "record";

export interface DayLabel {
	label: string;
	tone: Tone;
}

/**
 * The trigger text of a day. A deadline reads as `DueDate` does and takes
 * the `deadlineTone` of its day: see `formatDeadlineDay`.
 */
export function dayLabel(
	intent: DateIntent,
	day: CalendarDay,
	today: CalendarDay,
): DayLabel {
	const days = daysBetween(today, day);
	if (intent !== "deadline") {
		return { label: formatIsoDateLabel(day), tone: "neutral" };
	}
	return {
		label: formatDeadlineDay(days, formatIsoDateLabel(day)),
		tone: deadlineTone(days),
	};
}
