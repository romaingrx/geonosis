import { TZDate } from "@date-fns/tz";
import { i18n } from "@geonosis/i18n";
import { msg } from "@lingui/core/macro";
import {
	type ClockTime,
	type DateInput,
	type FormatAbsoluteOptions,
	formatAbsoluteTime,
	formatClockTime,
	formatDateIn,
	formatDateRangeLabel,
	formatRelativeDay,
	fromIsoDate,
	toIsoDate,
} from "./date";
import { DAY_MS } from "./duration";
import type { Tone } from "./tone";

/** A day of the calendar, `YYYY-MM-DD`. It has no time zone. */
export type CalendarDay = string;

/** A local-midnight `Date`, which the calendar grid reads. */
export function dayToDate(day: CalendarDay): Date {
	const date = ISO_DAY.test(day) ? fromIsoDate(day) : undefined;
	if (!date) throw new Error(`"${day}" is not a YYYY-MM-DD day.`);
	return date;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The calendar day of `instant` in `timeZone`, or in the browser zone. */
export function dayOf(
	instant: Date,
	timeZone: string | undefined,
): CalendarDay {
	return toIsoDate(new TZDate(instant, timeZone));
}

export function todayIn(timeZone: string | undefined): CalendarDay {
	return dayOf(new Date(), timeZone);
}

export function daysBetween(from: CalendarDay, to: CalendarDay): number {
	const ms = dayToDate(to).getTime() - dayToDate(from).getTime();
	// A day across a DST change lasts 23 or 25 hours.
	return Math.round(ms / DAY_MS);
}

export function addDays(day: CalendarDay, days: number): CalendarDay {
	const date = dayToDate(day);
	return toIsoDate(
		new Date(date.getFullYear(), date.getMonth(), date.getDate() + days),
	);
}

/** A first day of the week: 0 is Sunday, 1 is Monday. */
export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Week {
	first: CalendarDay;
	last: CalendarDay;
	/** The seven days, in order. */
	days: ReadonlyArray<CalendarDay>;
}

/** The week that contains `day`. */
export function weekOf(day: CalendarDay, weekStartsOn: WeekStart): Week {
	const offset = (dayToDate(day).getDay() - weekStartsOn + 7) % 7;
	const first = addDays(day, -offset);
	return {
		first,
		last: addDays(first, 6),
		days: Array.from({ length: 7 }, (_, index) => addDays(first, index)),
	};
}

/** The quarter that contains `date`: "Q4 2026". `Intl` has no quarter. */
export function formatQuarter(date: Date): string {
	const quarter = Math.floor(date.getMonth() / 3) + 1;
	const year = String(date.getFullYear());
	return i18n._(msg`Q${quarter} ${year}`);
}

/** Two days in the shape of `formatIsoDateLabel`: "Nov 9 – 15, 2026". */
export function formatDayRange(first: CalendarDay, last: CalendarDay): string {
	return formatDateRangeLabel(dayToDate(first), dayToDate(last));
}

export function formatDay(
	day: CalendarDay,
	options: Intl.DateTimeFormatOptions,
): string {
	return formatDateIn(dayToDate(day), options);
}

/** The calendar days from `now` to `instant` in `timeZone`. */
export function calendarDaysUntil(
	instant: Date,
	now: Date,
	timeZone: string | undefined,
): number {
	return daysBetween(dayOf(now, timeZone), dayOf(instant, timeZone));
}

/** A deadline closer than this many days reads as a relative day. */
const DEADLINE_HORIZON_DAYS = 7;

/**
 * The urgency of an open deadline `days` calendar days away: danger after
 * its day, warning on its day, neutral before it. Only the deadlines that
 * need an action today take a color.
 */
export function deadlineTone(days: number): Tone {
	if (days < 0) return "danger";
	return days === 0 ? "warning" : "neutral";
}

/**
 * A deadline `days` calendar days away: "today" or "in 3 days, 09:00"
 * within the horizon, and `absolute` beyond it.
 */
export function formatDeadlineDay(
	days: number,
	absolute: string,
	timeText?: string,
): string {
	if (Math.abs(days) >= DEADLINE_HORIZON_DAYS) return absolute;
	const dayText = formatRelativeDay(days);
	if (timeText === undefined) return dayText;
	return i18n._(msg`${dayText}, ${timeText}`);
}

/**
 * The deadline `date`, `days` calendar days after `now`, as
 * `formatDeadlineDay` writes it. `showTime` adds the clock time in the
 * time zone. A deadline that passed earlier today always shows it, so it
 * reads apart from a deadline later today.
 */
export function formatDeadline(
	date: DateInput,
	days: number,
	options: FormatAbsoluteOptions & { now: Date },
): string {
	const instant = new Date(date);
	const passedToday = days === 0 && instant.getTime() < options.now.getTime();
	const clock =
		options.showTime || passedToday
			? formatClockTime(
					zonedMoment(instant, options.timeZone).time,
					options.timeFormat,
				)
			: undefined;
	return formatDeadlineDay(days, formatAbsoluteTime(date, options), clock);
}

export interface ZonedMoment {
	day: CalendarDay;
	time: ClockTime;
}

export function zonedMoment(
	instant: Date,
	timeZone: string | undefined,
): ZonedMoment {
	const zoned = new TZDate(instant, timeZone);
	return {
		day: toIsoDate(zoned),
		time: { hour: zoned.getHours(), minute: zoned.getMinutes() },
	};
}

/**
 * The ISO instant of a day and a clock time in `timeZone`, or in the
 * browser zone when it is `undefined`.
 */
export function instantAt(
	day: CalendarDay,
	time: ClockTime,
	timeZone: string | undefined,
): string {
	const date = dayToDate(day);
	const fields = [
		date.getFullYear(),
		date.getMonth(),
		date.getDate(),
		time.hour,
		time.minute,
	] as const;
	const instant =
		timeZone === undefined
			? new Date(...fields)
			: new TZDate(...fields, timeZone);
	return new Date(instant.getTime()).toISOString();
}
