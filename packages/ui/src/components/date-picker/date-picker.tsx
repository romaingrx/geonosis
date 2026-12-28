import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { DateIcon } from "../../icons";
import { type CalendarDay, todayIn } from "../../lib/calendar-day";
import { useTimeZoneContext } from "../timezone";
import { DayPanel } from "./day-panel";
import { type DateIntent, dayLabel } from "./intent";
import { PickerShell, type PickerTriggerProps } from "./picker-shell";

export interface DatePickerProps extends PickerTriggerProps {
	intent: DateIntent;
	/** `YYYY-MM-DD`, or `null` when unset. */
	value: CalendarDay | null;
	/** `null` when the Clear button empties the value. */
	onChange: (next: CalendarDay | null) => void;
	placeholder?: ReactNode;
	clearable?: boolean;
	/** The trigger text of a set value, in place of the label of `intent`. */
	children?: string;
}

/**
 * A calendar day with no time and no time zone. A pick closes the picker.
 * Extra props land on the trigger button.
 */
export function DatePicker({
	intent,
	value,
	onChange,
	placeholder,
	clearable = false,
	children,
	...trigger
}: DatePickerProps) {
	const { timeZone } = useTimeZoneContext();
	const today = todayIn(timeZone);
	const day = value === null ? null : dayLabel(intent, value, today);

	return (
		<PickerShell
			icon={DateIcon}
			label={day === null ? null : (children ?? day.label)}
			tone={day?.tone ?? "neutral"}
			placeholder={placeholder}
			sheetTitle={t`Date`}
			{...trigger}
		>
			{(close) => (
				<DayPanel
					intent={intent}
					value={value}
					today={today}
					onPick={(next) => {
						if (next !== value) onChange(next);
						close();
					}}
					onClear={
						clearable && value !== null
							? () => {
									onChange(null);
									close();
								}
							: undefined
					}
				/>
			)}
		</PickerShell>
	);
}
