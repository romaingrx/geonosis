import { msg, t } from "@lingui/core/macro";
import { PANEL_CALENDAR_CLASS } from "../../../components/date-picker";
import { formatIsoDateLabel, fromIsoDate, toIsoDate } from "../../../lib/date";
import { dayPickerLocale } from "../../../lib/day-picker-locale";
import { Button } from "../../../ui/button";
import { Calendar } from "../../../ui/calendar";
import { NoValue } from "../../../value/no-value";
import type { KindLabelProps, KindPanelProps, UiKindHandler } from "./types";

/**
 * Single-day filter (distinct from `dateRange`). Wire shape is the
 * ISO `YYYY-MM-DD` string; the panel works in `Date` and serializes
 * on commit. Snap-closed kind — picking a day applies immediately.
 */
function DatePanel({
	field,
	current,
	onApply,
	onClear,
}: KindPanelProps<"date", string>) {
	const selected = fromIsoDate(current.value);

	function handleSelect(date: Date | undefined) {
		if (!date) {
			if (current.value) onClear();
			return;
		}
		const value = toIsoDate(date);
		if (value === current.value) return;
		onApply({ kind: "date", key: field.key, operator: "is", value });
	}

	return (
		<div className="flex flex-col">
			<Calendar
				className={PANEL_CALENDAR_CLASS}
				locale={dayPickerLocale()}
				mode="single"
				selected={selected}
				onSelect={handleSelect}
				// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
				autoFocus
			/>
			{current.value && (
				<div className="border-t p-2">
					<Button
						type="button"
						variant="ghost"
						size="xs"
						onClick={onClear}
						className="w-full text-muted-foreground"
					>
						{t`Clear ${field.label.toLowerCase()}`}
					</Button>
				</div>
			)}
		</div>
	);
}

function DateLabel({ entry }: KindLabelProps<"date", string>) {
	if (!entry.value) return <NoValue />;
	return <span>{formatIsoDateLabel(entry.value)}</span>;
}

export const dateUiHandler: UiKindHandler<"date", string> = {
	kind: "date",
	defaultOperator: "is",
	operators: [{ value: "is", label: msg`is` }],
	emptyValue: () => "",
	Panel: DatePanel,
	Label: DateLabel,
};
