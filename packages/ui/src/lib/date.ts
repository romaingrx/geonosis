/**
 * Date + time formatting primitives shared across the UI. Uses native
 * `Intl` — no external date library, no locale bundle overhead. Every
 * helper defaults to the active app locale (`i18n.locale`) so dates
 * and times follow the UI language without threading a locale through
 * each call site.
 *
 * Callers should prefer the `<Time>` component for rendering;
 * these helpers are exposed for scripts, tests, or places where a
 * plain string is needed (toast messages, search results, etc.).
 */

import { i18n } from "@geonosis/i18n";
import { msg } from "@lingui/core/macro";

const UNITS: { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
	{ unit: "year", ms: 365 * 24 * 3600 * 1000 },
	{ unit: "month", ms: 30 * 24 * 3600 * 1000 },
	{ unit: "week", ms: 7 * 24 * 3600 * 1000 },
	{ unit: "day", ms: 24 * 3600 * 1000 },
	{ unit: "hour", ms: 3600 * 1000 },
	{ unit: "minute", ms: 60 * 1000 },
];

/**
 * Active UI locale for `Intl` calls. `undefined` (browser default)
 * only before `activateLocale()` has run — in practice that is limited
 * to tooling importing these helpers outside the app boot path.
 */
export function activeLocale(): string | undefined {
	return i18n.locale || undefined;
}

const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

/** Per-locale formatter cache — construction is the expensive part. */
function relativeFormatter(
	style: Intl.RelativeTimeFormatStyle = "long",
	numeric: Intl.RelativeTimeFormatNumeric = "auto",
): Intl.RelativeTimeFormat {
	const locale = activeLocale() ?? "";
	const key = `${locale}:${style}:${numeric}`;
	let formatter = relativeFormatters.get(key);
	if (!formatter) {
		formatter = new Intl.RelativeTimeFormat(locale || undefined, {
			numeric,
			style,
		});
		relativeFormatters.set(key, formatter);
	}
	return formatter;
}

export type DateInput = string | Date | number;

function toDate(value: DateInput): Date {
	return value instanceof Date ? value : new Date(value);
}

/**
 * Human-readable relative time — "2 hours ago", "in 3 days".
 * Falls back to "just now" inside a minute.
 */
export function formatRelativeTime(
	value: DateInput,
	now: Date,
	style: Intl.RelativeTimeFormatStyle = "long",
): string {
	const delta = toDate(value).getTime() - now.getTime();
	const absDelta = Math.abs(delta);
	for (const { unit, ms } of UNITS) {
		if (absDelta >= ms) {
			return relativeFormatter(style).format(
				Math.sign(delta) * Math.round(absDelta / ms),
				unit,
			);
		}
	}
	return i18n._(msg`just now`);
}

const DAY_UNITS: { unit: Intl.RelativeTimeFormatUnit; days: number }[] = [
	{ unit: "year", days: 365 },
	{ unit: "month", days: 30 },
	{ unit: "week", days: 7 },
];

/**
 * "today", "tomorrow", "in 3 days", "2 days ago", and from a week the
 * largest whole unit: 10 days read "1 week ago", 45 days "in 1 month".
 * Lower case, as `formatRelativeTime` writes "yesterday" and "just now",
 * so the two read alike in one column and inside a sentence.
 */
export function formatRelativeDay(days: number): string {
	const span = DAY_UNITS.find((entry) => Math.abs(days) >= entry.days);
	if (span === undefined) return relativeFormatter().format(days, "day");
	// "auto" writes "last week" for 7 to 13 days ago, which reads as the
	// calendar week before this one.
	return relativeFormatter("long", "always").format(
		Math.sign(days) * Math.floor(Math.abs(days) / span.days),
		span.unit,
	);
}

export interface FormatAbsoluteOptions {
	/** Include hour + minute. Defaults to `false` (date only). */
	showTime?: boolean;
	/** Locale override; defaults to the active app locale. */
	locale?: Intl.LocalesArgument;
	/** IANA timezone override; defaults to the browser timezone. */
	timeZone?: string;
	/** Hour display preference; `null`/`undefined` use the browser locale. */
	timeFormat?: TimeFormat | null;
}

const TIME_FORMATS = ["12h", "24h"] as const;

export type TimeFormat = (typeof TIME_FORMATS)[number];

export function parseTimeFormat(value: unknown): TimeFormat | null {
	return TIME_FORMATS.find((format) => format === value) ?? null;
}

/**
 * Absolute local time — "Apr 16, 2026" or "Apr 16, 2026, 3:42 PM".
 * Uses medium `dateStyle` and short `timeStyle` for readability.
 */
export function formatAbsoluteTime(
	value: DateInput,
	{
		showTime = false,
		locale,
		timeZone,
		timeFormat,
	}: FormatAbsoluteOptions = {},
): string {
	return new Intl.DateTimeFormat(locale ?? activeLocale(), {
		timeZone,
		dateStyle: "medium",
		...(showTime
			? { timeStyle: "short", ...timeFormatOptions(timeFormat) }
			: {}),
	}).format(toDate(value));
}

function timeFormatOptions(
	timeFormat: TimeFormat | null | undefined,
): Pick<Intl.DateTimeFormatOptions, "hourCycle"> {
	switch (timeFormat) {
		case "12h":
			return { hourCycle: "h12" };
		case "24h":
			return { hourCycle: "h23" };
		case null:
		case undefined:
			return {};
	}
}

export interface ClockTime {
	/** 0-23. */
	hour: number;
	minute: number;
}

/** "2:30 PM" (`12h`), "14:30" (`24h`), or the locale default when unset. */
export function formatClockTime(
	time: ClockTime,
	timeFormat: TimeFormat | null | undefined,
): string {
	return new Intl.DateTimeFormat(activeLocale(), {
		timeZone: "UTC",
		hour: "numeric",
		minute: "2-digit",
		...timeFormatOptions(timeFormat),
	}).format(Date.UTC(1970, 0, 1, time.hour, time.minute));
}

const CLOCK_TIME_PATTERN =
	/^(\d{1,2})(?:\s*[:h.]?\s*(\d{2})|\s*h)?\s*(?:([ap])\.?\s*m?\.?)?$/i;

/** Parse "14:30", "14 h 30", "14.30", "2:30 pm", "9", or "0905"; `null` when malformed. */
export function parseClockTime(text: string): ClockTime | null {
	const match = CLOCK_TIME_PATTERN.exec(text.trim());
	if (!match) return null;
	const [, hourText, minuteText, period] = match;
	let hour = Number(hourText);
	const minute = Number(minuteText ?? "0");
	if (Number.isNaN(hour) || Number.isNaN(minute) || minute > 59) return null;
	if (period) {
		if (hour < 1 || hour > 12) return null;
		hour = (hour % 12) + (period.toLowerCase() === "p" ? 12 : 0);
	} else if (hour > 23) {
		return null;
	}
	return { hour, minute };
}

/** The time of day of an ISO `HH:MM:SS` string, without its seconds. */
export function clockTimeOfIso(time: string): ClockTime {
	const clock = parseClockTime(time.slice(0, 5));
	if (clock === null) throw new Error(`"${time}" is not an HH:MM time.`);
	return clock;
}

export function isoTimeOfClock({ hour, minute }: ClockTime): string {
	return new Date(Date.UTC(1970, 0, 1, hour, minute))
		.toISOString()
		.slice(11, 19);
}

/** Strict ISO 8601 timestamp — safe for the `<time dateTime>` attribute. */
export function toIsoString(value: DateInput): string {
	return toDate(value).toISOString();
}

export interface DateLeafParts {
	/** Short month label, e.g. "Aug" / "août". */
	month: string;
	/** Day of month, e.g. "28". */
	day: string;
}

export interface FormatDateLeafOptions {
	/** Locale override; defaults to the active app locale. */
	locale?: Intl.LocalesArgument;
	/** IANA timezone override; defaults to the browser timezone. */
	timeZone?: string;
}

/** The month/day pair a calendar-leaf anchor renders (see `<DateLeaf>`). */
export function formatDateLeafParts(
	value: DateInput,
	{ locale, timeZone }: FormatDateLeafOptions = {},
): DateLeafParts {
	const date = toDate(value);
	const resolved = locale ?? activeLocale();
	return {
		month: new Intl.DateTimeFormat(resolved, {
			month: "short",
			timeZone,
		}).format(date),
		day: new Intl.DateTimeFormat(resolved, { day: "numeric", timeZone }).format(
			date,
		),
	};
}

/**
 * Calendar-day ISO format (`YYYY-MM-DD`) — for wire shapes that store
 * a day without a time, such as the parameters of a date-range filter. Uses local
 * calendar fields so a `Date` constructed at midnight local time
 * round-trips without timezone drift.
 */
export function toIsoDate(date: Date): string {
	const yyyy = date.getFullYear().toString().padStart(4, "0");
	const mm = (date.getMonth() + 1).toString().padStart(2, "0");
	const dd = date.getDate().toString().padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parse a `YYYY-MM-DD` string into a local-midnight `Date`. Returns
 * `undefined` for empty / malformed input — callers can fall through
 * to "no date" without try/catch.
 */
export function fromIsoDate(iso: string): Date | undefined {
	if (!iso) return undefined;
	const [y, m, d] = iso.split("-").map((p) => Number.parseInt(p, 10));
	if (!y || !m || !d || Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) {
		return undefined;
	}
	return new Date(y, m - 1, d);
}

const ISO_DATE_LABEL_FORMAT: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "short",
	day: "numeric",
};

/**
 * Compact label for an ISO calendar day — "Apr 15, 2026". Suitable
 * for pills, chips, and other short surfaces; year is included
 * because filter pills outlive the year boundary and bare "Apr 15"
 * gets ambiguous fast. Falls back to the raw ISO string for
 * malformed input rather than throwing.
 */
export function formatIsoDateLabel(iso: string): string {
	if (!iso) return "";
	const date = fromIsoDate(iso);
	if (!date) return iso;
	return new Intl.DateTimeFormat(activeLocale(), ISO_DATE_LABEL_FORMAT).format(
		date,
	);
}

/** Two days in the shape of `formatIsoDateLabel`: "Nov 9 – 15, 2026". */
export function formatDateRangeLabel(from: Date, to: Date): string {
	return new Intl.DateTimeFormat(
		activeLocale(),
		ISO_DATE_LABEL_FORMAT,
	).formatRange(from, to);
}

/** One day in `options`, in the active locale. */
export function formatDateIn(
	date: Date,
	options: Intl.DateTimeFormatOptions,
): string {
	return new Intl.DateTimeFormat(activeLocale(), options).format(date);
}
