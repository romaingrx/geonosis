import type { RangeValue } from "@geonosis/contracts/filters";
import { msg, t } from "@lingui/core/macro";
import { useState } from "react";
import {
	NumberInput,
	parseLocaleNumber,
} from "../../../components/number-input";
import { Text } from "../../../components/text";
import { useValueChange } from "../../../hooks/use-value-change";
import { fromWireDecimal } from "../../../lib/decimal";
import { Button } from "../../../ui/button";
import { FloatValue } from "../../../value/float-value";
import { unitSymbol, type Unit } from "../../../value/format";
import { NoValue } from "../../../value/no-value";
import { usePanelDraft } from "../panel-draft";
import type { KindLabelProps, KindPanelProps, UiKindHandler } from "./types";
import { useFieldAutoFocus } from "./use-field-auto-focus";

/**
 * Per-kind extension props for `range`. Kept minimal in v1 — the
 * panel is two free-form numeric inputs sharing a frame. Future
 * enhancements (slider with bounds, histogram bins) will surface here
 * as optional fields without breaking existing call sites.
 */
export interface RangeFieldExt {
	/** Optional unit suffix shown inside each input (right side) and
	 *  on each bound of the pill (`"0.5 kg – 0.9 kg"`). Pure display — never
	 *  touches URL serialization. */
	unit?: Unit;
	/** Override the pill formatter's default decimal precision (3, per
	 *  `DEFAULT_FLOAT_DECIMALS`). When set, the inputs refuse a bound
	 *  with more decimals. */
	decimals?: number;
}

interface DraftState {
	min: string;
	max: string;
}

const EMPTY_VALUE: RangeValue = { min: null, max: null };

function valueToDraft(value: RangeValue): DraftState {
	return {
		min: value.min === null ? "" : fromWireDecimal(String(value.min)),
		max: value.max === null ? "" : fromWireDecimal(String(value.max)),
	};
}

function rangeKey(value: RangeValue): string {
	return `${String(value.min)}:${String(value.max)}`;
}

function RangePanel({
	field,
	current,
	onCommit,
	onApply,
	onClear,
}: KindPanelProps<"range", RangeValue, RangeFieldExt>) {
	const autoFocus = useFieldAutoFocus();
	const [draft, setDraft] = useState<DraftState>(() =>
		valueToDraft(current.value),
	);

	// The draft follows an outside change of the value — the URL edited
	// directly, the "Clear filters" command, another tab pushing new search
	// state — but not the echo of its own commit, which would clobber the
	// text in progress.
	const [committed, setCommitted] = useState(() => rangeKey(current.value));
	useValueChange(rangeKey(current.value), (key) => {
		if (key === committed) return;
		setCommitted(key);
		setDraft(valueToDraft(current.value));
	});

	const parsed: RangeValue = {
		min: parseLocaleNumber(draft.min, field.decimals),
		max: parseLocaleNumber(draft.max, field.decimals),
	};
	const isMinUnreadable = Number.isNaN(parsed.min);
	const isMaxUnreadable = Number.isNaN(parsed.max);

	function commit({ closeOnApply }: { closeOnApply: boolean }) {
		if (isMinUnreadable || isMaxUnreadable) return;
		if (parsed.min === null && parsed.max === null) {
			if (current.value.min !== null || current.value.max !== null) {
				setCommitted(rangeKey(EMPTY_VALUE));
				onClear();
			}
			return;
		}
		// Skip the no-op apply when nothing changed — saves a URL round-trip.
		if (parsed.min === current.value.min && parsed.max === current.value.max) {
			return;
		}
		const next = {
			kind: "range" as const,
			key: field.key,
			operator: "between" as const,
			value: parsed,
		};
		setCommitted(rangeKey(parsed));
		if (closeOnApply) onApply(next);
		else onCommit(next);
	}

	usePanelDraft({
		// Unreadable text is `NaN`, which differs from each bound.
		isEdited: () =>
			parsed.min !== current.value.min || parsed.max !== current.value.max,
		commit: () => commit({ closeOnApply: false }),
	});

	const hasValue = current.value.min !== null || current.value.max !== null;

	// Soft validation: highlight inputs when both bounds parse and
	// `min > max`. We don't block commit — the URL stays loud, and the
	// (zero-row) server response is also a meaningful signal — but
	// surfacing the contradiction inline saves a round-trip.
	const hasInversion =
		parsed.min !== null && parsed.max !== null && parsed.min > parsed.max;

	// ArrowLeft → onBack isn't wired here on purpose. Focus lives in
	// the inputs; intercepting ArrowLeft would steal cursor movement.
	// Users dismiss via Escape (popover-level) or by clicking out.
	return (
		// oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the handlers only keep and follow the focus of the inputs.
		<div
			className="flex flex-col gap-2 p-2"
			onMouseDown={(event) => {
				// A press beside the inputs must not blur them, because a blur
				// applies the draft.
				if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
			}}
			onBlur={(event) => {
				// A step to the other bound is still the same edit. An apply there
				// can close the panel before the user types that bound.
				if (event.currentTarget.contains(event.relatedTarget)) return;
				commit({ closeOnApply: false });
			}}
		>
			<div className="flex items-center gap-1">
				<RangeBoundInput
					bound="min"
					fieldKey={field.key}
					unit={field.unit}
					value={draft.min}
					// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
					autoFocus={autoFocus}
					invalid={hasInversion || isMinUnreadable}
					onChange={(value) => setDraft((prev) => ({ ...prev, min: value }))}
					onEnter={() => commit({ closeOnApply: true })}
				/>
				<span aria-hidden="true" className="px-0.5 text-muted-foreground">
					–
				</span>
				<RangeBoundInput
					bound="max"
					fieldKey={field.key}
					unit={field.unit}
					value={draft.max}
					invalid={hasInversion || isMaxUnreadable}
					onChange={(value) => setDraft((prev) => ({ ...prev, max: value }))}
					onEnter={() => commit({ closeOnApply: true })}
				/>
			</div>
			{hasInversion && (
				<Text
					as="p"
					size="caption"
					className="px-1 text-destructive"
					role="alert"
				>
					{t`Min must be ≤ Max.`}
				</Text>
			)}
			{hasValue && !hasInversion && (
				<Button
					type="button"
					variant="ghost"
					size="xs"
					onClick={() => {
						setCommitted(rangeKey(EMPTY_VALUE));
						setDraft(valueToDraft(EMPTY_VALUE));
						onClear();
					}}
					className="w-full text-muted-foreground"
				>
					{t`Clear`}
				</Button>
			)}
		</div>
	);
}

function RangeBoundInput({
	bound,
	fieldKey,
	unit,
	value,
	autoFocus,
	invalid,
	onChange,
	onEnter,
}: {
	bound: "min" | "max";
	fieldKey: string;
	unit: Unit | undefined;
	value: string;
	autoFocus?: boolean;
	invalid?: boolean;
	onChange: (value: string) => void;
	onEnter: () => void;
}) {
	const id = `${fieldKey}-range-${bound}`;
	const ariaLabel = bound === "min" ? t`Minimum` : t`Maximum`;
	const operatorGlyph = bound === "min" ? "≥" : "≤";
	const placeholder = bound === "min" ? t`no lower bound` : t`no upper bound`;
	return (
		<NumberInput
			id={id}
			aria-label={ariaLabel}
			aria-invalid={invalid ? true : undefined}
			// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
			autoFocus={autoFocus}
			value={value}
			placeholder={placeholder}
			prefix={operatorGlyph}
			suffix={unitSymbol(unit)}
			frameClassName="flex-1"
			onChange={(event) => onChange(event.target.value)}
			onKeyDown={(event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					onEnter();
				}
			}}
		/>
	);
}

function RangeLabel({
	field,
	entry,
}: KindLabelProps<"range", RangeValue, RangeFieldExt>) {
	const { min, max } = entry.value;
	const decimals = field.decimals;
	if (min === null && max === null) return <NoValue />;
	// One-sided ranges render as a single decorated value — `<FloatValue
	// prefix>` owns the operator glyph so the pill matches what a cell
	// would render with the same precision and unit.
	if (min === null) {
		return (
			<FloatValue
				value={max}
				decimals={decimals}
				unit={field.unit}
				prefix="≤"
			/>
		);
	}
	if (max === null) {
		return (
			<FloatValue
				value={min}
				decimals={decimals}
				unit={field.unit}
				prefix="≥"
			/>
		);
	}
	// A locale can put the symbol before the number ("€0.50" in `en`), so
	// each bound carries the unit.
	return (
		<>
			<FloatValue value={min} decimals={decimals} unit={field.unit} />
			<span className="mx-1 text-muted-foreground">–</span>
			<FloatValue value={max} decimals={decimals} unit={field.unit} />
		</>
	);
}

export const rangeUiHandler: UiKindHandler<"range", RangeValue, RangeFieldExt> =
	{
		kind: "range",
		defaultOperator: "between",
		operators: [{ value: "between", label: msg`between` }],
		emptyValue: () => EMPTY_VALUE,
		Panel: RangePanel,
		Label: RangeLabel,
	};
