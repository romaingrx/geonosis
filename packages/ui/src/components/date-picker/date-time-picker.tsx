import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { DateTimeIcon } from "../../icons";
import {
	type CalendarDay,
	instantAt,
	todayIn,
	zonedMoment,
} from "../../lib/calendar-day";
import {
	type ClockTime,
	formatClockTime,
	parseClockTime,
} from "../../lib/date";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import { useTimeZoneContext } from "../timezone";
import { DayPanel } from "./day-panel";
import { type DateIntent, dayLabel } from "./intent";
import { ParsedInput } from "./parsed-input";
import { PickerShell, type PickerTriggerProps } from "./picker-shell";

/** Start of the business day, applied when a day is picked before a time. */
const DEFAULT_TIME: ClockTime = { hour: 9, minute: 0 };

const TIME_CHIPS: ReadonlyArray<ClockTime> = [
	DEFAULT_TIME,
	{ hour: 12, minute: 0 },
	{ hour: 14, minute: 0 },
	{ hour: 17, minute: 0 },
];

export interface DateTimePickerProps extends PickerTriggerProps {
	intent: DateIntent;
	/** ISO 8601 instant, or `null` when unset. */
	value: string | null;
	/** `null` when the Clear button empties the value. */
	onChange: (next: string | null) => void;
	placeholder?: ReactNode;
	clearable?: boolean;
	/** Opens the picker when it mounts. */
	defaultOpen?: boolean;
}

/**
 * A day and a clock time bound to an ISO instant, in the preferred time
 * zone and hour cycle. Extra props land on the trigger button.
 */
export function DateTimePicker({
	intent,
	value,
	onChange,
	placeholder,
	clearable = false,
	defaultOpen,
	...trigger
}: DateTimePickerProps) {
	const { timeZone, timeFormat } = useTimeZoneContext();
	const today = todayIn(timeZone);
	const moment =
		value === null ? null : zonedMoment(parseInstant(value), timeZone);
	const day = moment ? dayLabel(intent, moment.day, today) : null;
	const commit = (on: CalendarDay, at: ClockTime) => {
		const same =
			moment?.day === on &&
			moment.time.hour === at.hour &&
			moment.time.minute === at.minute;
		if (!same) onChange(instantAt(on, at, timeZone));
	};
	const example = formatClockTime(DEFAULT_TIME, timeFormat);
	let label: string | null = null;
	if (moment && day) {
		const dayText = day.label;
		const timeText = formatClockTime(moment.time, timeFormat);
		label = t`${dayText}, ${timeText}`;
	}

	return (
		<PickerShell
			icon={DateTimeIcon}
			label={label}
			tone={day?.tone ?? "neutral"}
			placeholder={placeholder}
			sheetTitle={t`Date and time`}
			defaultOpen={defaultOpen}
			{...trigger}
		>
			{() => (
				<>
					<DayPanel
						intent={intent}
						value={moment?.day ?? null}
						today={today}
						onPick={(on) => commit(on, moment?.time ?? DEFAULT_TIME)}
						onClear={clearable && moment ? () => onChange(null) : undefined}
					/>
					<div className="flex flex-col gap-2 border-t p-2 max-md:px-1">
						<div className="grid grid-cols-4 gap-1">
							{TIME_CHIPS.map((chip) => (
								<Button
									key={chip.hour}
									type="button"
									variant="outline"
									size="xs"
									aria-pressed={
										moment?.time.hour === chip.hour &&
										moment.time.minute === chip.minute
									}
									onClick={() => commit(moment?.day ?? today, chip)}
									className={cn(
										textVariants({
											size: "inherit",
											weight: "normal",
											tabular: true,
										}),
										"px-1 aria-pressed:bg-accent aria-pressed:font-medium max-md:min-h-11",
									)}
								>
									{formatClockTime(chip, timeFormat)}
								</Button>
							))}
						</div>
						<ParsedInput
							aria-label={t`Time`}
							value={moment?.time ?? null}
							format={(time) => formatClockTime(time, timeFormat)}
							parse={parseClockTime}
							onCommit={(at) => commit(moment?.day ?? today, at)}
							placeholder={example}
							hint={t`Enter a time such as ${example}.`}
						/>
					</div>
				</>
			)}
		</PickerShell>
	);
}

function parseInstant(value: string): Date {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new TypeError(`DateTimePicker needs an ISO instant, got "${value}".`);
	}
	return date;
}
