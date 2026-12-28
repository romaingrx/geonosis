import { t } from "@lingui/core/macro";
import { useState } from "react";
import { CloseIcon } from "../../icons";
import { type CalendarDay, dayToDate } from "../../lib/calendar-day";
import { toIsoDate } from "../../lib/date";
import { dayPickerLocale } from "../../lib/day-picker-locale";
import { Calendar } from "../../ui/calendar";
import { IconButton } from "../icon-button";
import { dateTextPattern, formatDateText, parseDateText } from "./date-text";
import type { DateIntent } from "./intent";
import { PANEL_CALENDAR_CLASS } from "./panel-calendar";
import { ParsedInput } from "./parsed-input";

const RECORD_START_MONTH = new Date(1950, 0);

export interface DayPanelProps {
	intent: DateIntent;
	value: CalendarDay | null;
	today: CalendarDay;
	/** Called on every pick, also of the current day. */
	onPick: (day: CalendarDay) => void;
	/** Shows a Clear button beside the typed field. */
	onClear?: () => void;
}

/** The typed field and the calendar. */
export function DayPanel({
	intent,
	value,
	today,
	onPick,
	onClear,
}: DayPanelProps) {
	const todayDate = dayToDate(today);
	const [month, setMonth] = useState(() => dayToDate(value ?? today));
	const [monthValue, setMonthValue] = useState(value);
	if (monthValue !== value) {
		setMonthValue(value);
		if (value !== null) setMonth(dayToDate(value));
	}
	const record = intent === "record";
	const pattern = dateTextPattern();
	return (
		<div className="flex flex-col">
			<div className="flex items-start gap-2 border-b p-2 max-md:px-1">
				<ParsedInput
					aria-label={t`Date`}
					inputMode="numeric"
					value={value}
					format={formatDateText}
					parse={(text) => parseDateText(text, today)}
					onCommit={onPick}
					placeholder={pattern}
					hint={t`Enter a date as ${pattern}.`}
				/>
				{onClear ? (
					<IconButton
						label={t`Clear`}
						size="icon"
						onClick={onClear}
						className="max-md:mt-1.5"
					>
						<CloseIcon />
					</IconButton>
				) : null}
			</div>
			<Calendar
				className={PANEL_CALENDAR_CLASS}
				locale={dayPickerLocale()}
				mode="single"
				required
				today={todayDate}
				month={month}
				onMonthChange={setMonth}
				selected={value ? dayToDate(value) : undefined}
				onSelect={(date) => onPick(toIsoDate(date))}
				{...(record && {
					captionLayout: "dropdown" as const,
					startMonth: RECORD_START_MONTH,
					endMonth: new Date(todayDate.getFullYear(), 11),
				})}
			/>
		</div>
	);
}
