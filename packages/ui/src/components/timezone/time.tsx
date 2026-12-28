"use client";

import type { ComponentProps } from "react";
import { zonedMoment } from "../../lib/calendar-day";
import {
	type DateInput,
	formatAbsoluteTime,
	formatClockTime,
	formatRelativeTime,
	toIsoString,
} from "../../lib/date";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { useTimeFormat, useTimeZone } from "./timezone-provider";
import { useNow } from "./use-now";

export interface TimeProps extends Omit<
	ComponentProps<"time">,
	"dateTime" | "children"
> {
	/** ISO string, Date object, or epoch millis. */
	date: DateInput;
	/**
	 * Display format.
	 * - `"relative"` (default): "2 hours ago", "3 days ago", "just now".
	 * - `"compact"`: "49 min. ago" within a day, then the date and the time,
	 *   for a column of times beside other text.
	 * - `"absolute"`: "Apr 16, 2026" (see `showTime` to include time).
	 * - `"clock"`: "14:30" in the app locale, for a row whose date shows
	 *   elsewhere.
	 */
	format?: "relative" | "compact" | "absolute" | "clock";
	/** The visible text of a caller that formats the date itself, such as
	 *  `DueDate`. It replaces the text of `format`. */
	children?: string;
	/** Include hour + minute in the visible text. Default `false`. */
	showTime?: boolean;
	/**
	 * Wrap in a Tooltip showing the full local timestamp
	 * (always includes time). Default `true`.
	 */
	tooltip?: boolean;
	/** Locale override; defaults to the browser default. */
	locale?: Intl.LocalesArgument;
}

/**
 * Unified timestamp display across the app.
 *
 *   <Time date={run.created_at} />                     // "2 hours ago"
 *   <Time date={run.created_at} showTime />             // "2 hours ago" + time in tooltip
 *   <Time date={run.created_at} format="absolute" />    // "Apr 16, 2026"
 *   <Time date={createdAt} format="absolute" showTime />    // "Apr 16, 2026, 3:42 PM"
 *   <Time date={createdAt} tooltip={false} />               // bare text, no hover
 *
 * Renders a semantic `<time dateTime={iso}>` so assistive tech and
 * crawlers get the exact timestamp; the visible text is derived per
 * the `format` + `showTime` props. The `dateTime` ISO string is
 * always set — including when `tooltip={false}` — so screen readers
 * and scrapers still receive the machine-readable value. The tooltip
 * always shows the full local timestamp (date + time) regardless of
 * `showTime`, since its whole purpose is to surface the underlying
 * value.
 */
export function Time({
	date,
	format = "relative",
	children,
	showTime = false,
	tooltip = true,
	locale,
	className,
	...rest
}: TimeProps) {
	const timeZone = useTimeZone();
	const timeFormat = useTimeFormat();
	const iso = toIsoString(date);
	const text =
		children ??
		(format === "absolute"
			? formatAbsoluteTime(date, { showTime, locale, timeZone, timeFormat })
			: format === "clock"
				? formatClockTime(
						zonedMoment(new Date(date), timeZone).time,
						timeFormat,
					)
				: undefined);

	const full = formatAbsoluteTime(date, {
		showTime: true,
		locale,
		timeZone,
		timeFormat,
	});

	const node = (
		<time dateTime={iso} className={className} {...rest}>
			{text === undefined ? (
				<RelativeText
					date={date}
					style={format === "compact" ? "short" : "long"}
					afterADay={format === "compact" ? full : undefined}
				/>
			) : (
				<NumericText value={text} />
			)}
		</time>
	);

	if (!tooltip) return node;

	return (
		<Tooltip>
			<TooltipTrigger render={node} />
			<TooltipContent>{full}</TooltipContent>
		</Tooltip>
	);
}

const DAY_MS = 24 * 3600 * 1000;

function RelativeText({
	date,
	style,
	afterADay,
}: {
	date: DateInput;
	style: Intl.RelativeTimeFormatStyle;
	/** The text of a date more than a day old. */
	afterADay?: string;
}) {
	const now = useNow();
	const old =
		afterADay !== undefined &&
		now.getTime() - new Date(toIsoString(date)).getTime() > DAY_MS;
	return (
		<NumericText
			value={old ? afterADay : formatRelativeTime(date, now, style)}
		/>
	);
}

function NumericText({ value }: { value: string }) {
	const parts = value.split(/(\d+)/);
	if (parts.length === 1) return value;

	return parts.map((part, index) =>
		/^\d+$/.test(part) ? (
			// oxlint-disable-next-line react/no-array-index-key -- the parts of one string can repeat and never reorder
			<span key={`${part}-${index}`} className="tabular-nums">
				{part}
			</span>
		) : (
			part
		),
	);
}
