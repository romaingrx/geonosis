import type { FilterOperator } from "@geonosis/contracts/filters";
import { msg, t } from "@lingui/core/macro";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { PANEL_CALENDAR_CLASS } from "../../../components/date-picker";
import { formatIsoDateLabel, fromIsoDate, toIsoDate } from "../../../lib/date";
import { dayPickerLocale } from "../../../lib/day-picker-locale";
import { Button } from "../../../ui/button";
import { Calendar } from "../../../ui/calendar";
import { ToggleGroup, ToggleGroupItem } from "../../../ui/toggle-group";
import { NoValue } from "../../../value/no-value";
import type { KindLabelProps, KindPanelProps, UiKindHandler } from "./types";
import { WeekSwitcher } from "./week-switcher";

export interface DateRangeFieldExt {
	/** Shows a week, with a step to the week before or after, above the
	 *  operators. A pick of the week or of one of its days commits at once
	 *  and keeps the popover open. */
	weekSwitcher?: boolean;
}

/**
 * `dateRange` value editor — supports four operator views over the
 * same `[after, before]` value tuple. The operator chip strip at the
 * top picks which UI mode the calendar renders in:
 *
 *   - `is`     — single-day calendar; click commits `[d, d]`.
 *   - `before` — single-day calendar; click commits `["", d]`.
 *   - `after`  — single-day calendar; click commits `[d, ""]`.
 *   - `between` — range calendar; second click commits `[d1, d2]`.
 *
 * Switching operators on a committed value moves the tuple to the new
 * shape through `withOperator`; a switch to `between` commits nothing
 * until the second bound is picked. Operator state
 * is panel-local so chip clicks before any date is picked don't try
 * to commit an empty filter — the popover stays open for the user to
 * pick a date.
 */
function DateRangePanel({
	field,
	current,
	onCommit,
	onApply,
	onClear,
}: KindPanelProps<"dateRange", readonly [string, string], DateRangeFieldExt>) {
	// Operator lives in panel state so the user can switch modes before
	// picking a date. Initialised from the current FilterState so opening
	// an existing pill via its value token shows the right mode.
	const [operator, setOperator] = useState<DateRangeOperator>(
		dateRangeOperator(current.operator),
	);
	const [draft, setDraft] = useState<DateRange | undefined>(() =>
		parseTuple(current.value),
	);
	// A week pick or an operator switch can move the draft out of the shown
	// month, so the panel owns the month of the calendar.
	const [month, setMonth] = useState<Date | undefined>(draft?.from);

	function applyTuple(after: string, before: string, op: DateRangeOperator) {
		onApply({
			kind: "dateRange",
			key: field.key,
			operator: op,
			value: [after, before] as const,
		});
	}

	function handleWeekPick(after: string, before: string) {
		const op = after === before ? "is" : "between";
		const value = [after, before] as const;
		const next = parseTuple(value);
		setOperator(op);
		setDraft(next);
		setMonth(next?.from);
		onCommit({ kind: "dateRange", key: field.key, operator: op, value });
	}

	function handleSingle(date: Date | undefined) {
		if (!date) return;
		const tuple = singleOperatorTuple(operator, toIsoDate(date));
		setDraft(parseTuple(tuple));
		applyTuple(tuple[0], tuple[1], operator);
	}

	function handleRange(next: DateRange | undefined) {
		setDraft(next);
		if (next?.from && next.to && next.to.getTime() > next.from.getTime()) {
			applyTuple(toIsoDate(next.from), toIsoDate(next.to), "between");
		}
	}

	function handleOperatorChange(nextOp: DateRangeOperator) {
		setOperator(nextOp);
		// Empty value → operator switch is purely cosmetic; nothing to
		// commit yet. Keep the popover open so the user can pick a date.
		const [a, b] = current.value;
		if (!a && !b) return;
		const value = withOperator(current.value, nextOp);
		const next = parseTuple(value ?? current.value);
		setDraft(next);
		setMonth(next?.from);
		if (!value) return;
		onCommit({ ...current, operator: nextOp, value });
	}

	const hasValue = Boolean(draft?.from);

	return (
		<div className="flex flex-col">
			{field.weekSwitcher ? (
				<WeekSwitcher value={current.value} onPick={handleWeekPick} />
			) : null}
			<div className="border-b p-2">
				<ToggleGroup
					value={[operator]}
					onValueChange={([next]) => {
						if (isDateRangeOperator(next)) handleOperatorChange(next);
					}}
					variant="outline"
					size="sm"
					className="w-full"
				>
					<ToggleGroupItem value="is" className="flex-1">
						{t`is`}
					</ToggleGroupItem>
					<ToggleGroupItem value="before" className="flex-1">
						{t`before`}
					</ToggleGroupItem>
					<ToggleGroupItem value="after" className="flex-1">
						{t`after`}
					</ToggleGroupItem>
					<ToggleGroupItem value="between" className="flex-1">
						{t`between`}
					</ToggleGroupItem>
				</ToggleGroup>
			</div>
			{operator === "between" ? (
				<Calendar
					key="between"
					className={PANEL_CALENDAR_CLASS}
					locale={dayPickerLocale()}
					mode="range"
					month={month}
					onMonthChange={setMonth}
					selected={draft}
					onSelect={handleRange}
					resetOnSelect
					numberOfMonths={1}
					// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
					autoFocus
				/>
			) : (
				<Calendar
					key={operator}
					className={PANEL_CALENDAR_CLASS}
					locale={dayPickerLocale()}
					mode="single"
					month={month}
					onMonthChange={setMonth}
					selected={draft?.from}
					onSelect={handleSingle}
					numberOfMonths={1}
					// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
					autoFocus
				/>
			)}
			{hasValue && (
				<div className="border-t p-2">
					<Button
						type="button"
						variant="ghost"
						size="xs"
						onClick={() => {
							setDraft(undefined);
							onClear();
						}}
						className="w-full text-muted-foreground"
					>
						{t`Clear ${field.label.toLowerCase()}`}
					</Button>
				</div>
			)}
		</div>
	);
}

/**
 * Pill value renderer. The pill's operator token already shows
 * "is"/"before"/"after"/"between", so this just renders the date(s)
 * in the same `formatIsoDateLabel` shape used by the single-date
 * filter (`Apr 8, 2026`). Centralised on `formatIsoDateLabel` so the
 * `date` and `dateRange` filters stay visually consistent.
 */
function DateRangeLabel({
	entry,
}: KindLabelProps<"dateRange", readonly [string, string], DateRangeFieldExt>) {
	const [start, end] = entry.value;
	if (!start && !end) return <NoValue />;
	const operator = dateRangeOperator(entry.operator);
	switch (operator) {
		case "is":
		case "after":
			return <span>{formatIsoDateLabel(start || end)}</span>;
		case "before":
			return <span>{formatIsoDateLabel(end || start)}</span>;
		case "between":
			if (start && end) {
				return (
					<span>
						{formatIsoDateLabel(start)} – {formatIsoDateLabel(end)}
					</span>
				);
			}
			return <span>{formatIsoDateLabel(start || end)}</span>;
	}
}

const DATE_RANGE_OPERATORS = [
	"is",
	"before",
	"after",
	"between",
] as const satisfies ReadonlyArray<FilterOperator>;

type DateRangeOperator = (typeof DATE_RANGE_OPERATORS)[number];

function isDateRangeOperator(
	value: string | undefined,
): value is DateRangeOperator {
	return DATE_RANGE_OPERATORS.some((operator) => operator === value);
}

function dateRangeOperator(operator: FilterOperator): DateRangeOperator {
	if (!isDateRangeOperator(operator)) {
		throw new Error(`dateRange has no operator "${operator}"`);
	}
	return operator;
}

/** A one-day or one-sided tuple has no `to`, so the next click on the
 *  range calendar completes the range on either side of `from`. */
function parseTuple([after, before]: readonly [string, string]):
	| DateRange
	| undefined {
	const from = fromIsoDate(after || before);
	if (!from) return undefined;
	const to = after && before !== after ? fromIsoDate(before) : undefined;
	return { from, to };
}

/**
 * Moves the bounds to the URL keys of `operator`. A bound that both
 * operators share stays. `between` returns `null`: one bound alone
 * reads back as `after` or `before`, so the user must pick the other.
 */
function withOperator(
	[after, before]: readonly [string, string],
	operator: FilterOperator,
): readonly [string, string] | null {
	switch (dateRangeOperator(operator)) {
		case "is":
			return singleOperatorTuple("is", after || before);
		case "after":
			return singleOperatorTuple("after", after || before);
		case "before":
			return singleOperatorTuple("before", before || after);
		case "between":
			return null;
	}
}

function singleOperatorTuple(
	op: DateRangeOperator,
	iso: string,
): readonly [string, string] {
	switch (op) {
		case "is":
			return [iso, iso];
		case "before":
			return ["", iso];
		case "after":
			return [iso, ""];
		case "between":
			return [iso, iso];
	}
}

export const dateRangeUiHandler: UiKindHandler<
	"dateRange",
	readonly [string, string],
	DateRangeFieldExt
> = {
	kind: "dateRange",
	defaultOperator: "between",
	operators: [
		{ value: "is", label: msg`is` },
		{ value: "before", label: msg`before` },
		{ value: "after", label: msg`after` },
		{ value: "between", label: msg`between` },
	],
	emptyValue: () => ["", ""],
	withOperator,
	Panel: DateRangePanel,
	Label: DateRangeLabel,
};
