"use client";

import {
	type DateInput,
	formatDateLeafParts,
	fromIsoDate,
	toIsoString,
} from "../../lib/date";
import { cn } from "../../lib/utils";
import { Text } from "../text";
import { useTimeZone } from "./timezone-provider";

interface DateLeafBaseProps {
	/** Locale override; defaults to the active app locale. */
	locale?: Intl.LocalesArgument;
	className?: string;
}

export type DateLeafProps = DateLeafBaseProps &
	(
		| {
				/** An instant: ISO string, Date object, or epoch millis. */
				date: DateInput;
				day?: never;
		  }
		| {
				/** A calendar day, `YYYY-MM-DD`. No time zone moves it. */
				day: string;
				date?: never;
		  }
	);

/**
 * Calendar-leaf date anchor — a small month over a larger day number in a
 * bordered box. The agenda register's identity block for list rows; sized to the
 * `size-7` anchor grid so mixed rows keep one height. Monochrome by
 * design: the date informs, it does not signal.
 *
 * Renders a semantic `<time>`; the month/day text comes from
 * `formatDateLeafParts` so every call site formats identically.
 */
export function DateLeaf(props: DateLeafProps) {
	const { locale, className } = props;
	const timeZone = useTimeZone();
	const { month, day } =
		props.day === undefined
			? formatDateLeafParts(props.date, { locale, timeZone })
			: formatDateLeafParts(calendarDay(props.day), { locale });
	return (
		<time
			dateTime={props.date === undefined ? props.day : toIsoString(props.date)}
			data-slot="date-leaf"
			className={cn(
				"flex h-7 w-9 shrink-0 flex-col items-center justify-center rounded-md border bg-muted/40",
				className,
			)}
		>
			<Text
				as="span"
				size="caption"
				tone="muted"
				weight="medium"
				leading="none"
			>
				{month}
			</Text>
			<Text as="span" size="title" weight="semibold" tabular leading="none">
				{day}
			</Text>
		</time>
	);
}

/** The local midnight of *day*, which the formatter reads in the local zone. */
function calendarDay(day: string): Date {
	const date = fromIsoDate(day);
	if (!date) throw new Error(`"${day}" is not a YYYY-MM-DD day.`);
	return date;
}
