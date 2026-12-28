import { t } from "@lingui/core/macro";
import { useTimeZone } from "../../../components/timezone";
import { ChevronLeftIcon, ChevronRightIcon } from "../../../icons";
import {
	addDays,
	type CalendarDay,
	formatDay,
	formatDayRange,
	todayIn,
	weekOf,
} from "../../../lib/calendar-day";
import { localeWeekStart } from "../../../lib/day-picker-locale";
import { Button } from "../../../ui/button";
import { ToggleGroup, ToggleGroupItem } from "../../../ui/toggle-group";

export interface WeekSwitcherProps {
	value: readonly [string, string];
	/** Called with the first and the last day of the week, or one day twice. */
	onPick: (after: CalendarDay, before: CalendarDay) => void;
}

/** One week, with a step to the week before or after, and one of its days. */
export function WeekSwitcher({ value, onPick }: WeekSwitcherProps) {
	const weekStartsOn = localeWeekStart();
	const timeZone = useTimeZone();
	const anchor = value[0] || value[1] || todayIn(timeZone);
	const { first, last, days } = weekOf(anchor, weekStartsOn);
	const [after, before] = value;
	const pickedDay = after && after === before ? after : undefined;
	const isWeek = after === first && before === last;

	function pickWeek(day: CalendarDay) {
		const week = weekOf(day, weekStartsOn);
		onPick(week.first, week.last);
	}

	return (
		<div className="flex flex-col gap-2 border-b p-2">
			<div className="flex items-center gap-1">
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={t`Previous week`}
					onClick={() => pickWeek(addDays(first, -7))}
				>
					<ChevronLeftIcon />
				</Button>
				<Button
					type="button"
					variant={isWeek ? "secondary" : "ghost"}
					size="sm"
					aria-pressed={isWeek}
					className="flex-1"
					onClick={() => pickWeek(first)}
				>
					{formatDayRange(first, last)}
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={t`Next week`}
					onClick={() => pickWeek(addDays(first, 7))}
				>
					<ChevronRightIcon />
				</Button>
			</div>
			<ToggleGroup
				aria-label={t`Day of the week`}
				value={pickedDay ? [pickedDay] : []}
				onValueChange={([day]) => {
					if (day) onPick(day, day);
					else onPick(first, last);
				}}
				variant="outline"
				size="sm"
				className="w-full"
			>
				{days.map((day) => (
					<ToggleGroupItem
						key={day}
						value={day}
						aria-label={formatDay(day, { dateStyle: "full" })}
						className="flex-1 px-0"
					>
						{formatDay(day, { weekday: "short" })}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</div>
	);
}
