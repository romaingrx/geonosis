import { msg, t } from "@lingui/core/macro";
import { useState } from "react";
import {
	NumberInput,
	parseLocaleNumber,
} from "../../../components/number-input";
import { useValueChange } from "../../../hooks/use-value-change";
import { fromWireDecimal } from "../../../lib/decimal";
import { Button } from "../../../ui/button";
import { FloatValue } from "../../../value/float-value";
import { unitSymbol, type Unit } from "../../../value/format";
import { usePanelDraft } from "../panel-draft";
import type { KindLabelProps, KindPanelProps, UiKindHandler } from "./types";
import { useFieldAutoFocus } from "./use-field-auto-focus";

/**
 * Per-kind extension props for `number`. Same precision override as
 * `range`: a column can set its decimals (defaulting to `DEFAULT_FLOAT_DECIMALS` via `formatFloat`).
 */
export interface NumberFieldExt {
	/** Override the pill formatter's default decimal precision. When set,
	 *  the input refuses a number with more decimals. */
	decimals?: number;
	/** Optional unit suffix shown inside the input (right side) and on
	 *  the pill. */
	unit?: Unit;
}

function valueToDraft(value: number | null): string {
	return value === null ? "" : fromWireDecimal(String(value));
}

/**
 * Numeric-equals filter. The draft state is a string so the user can
 * type freely (including transient invalid forms like `"-"` or `"3."`);
 * we only commit when the parsed value differs from the current
 * filter. `0` is a valid filter value — distinct from "no filter."
 *
 * Decimal-locale tolerant via `parseLocaleNumber`, so users in `,`-
 * decimal locales aren't silently zeroed out.
 */
function NumberPanel({
	field,
	current,
	onApply,
	onClear,
}: KindPanelProps<"number", number | null, NumberFieldExt>) {
	const [draft, setDraft] = useState(() => valueToDraft(current.value));
	const autoFocus = useFieldAutoFocus();

	// The draft follows an outside change of the value (a URL edit, the
	// Clear command), but not the echo of its own commit.
	const [committed, setCommitted] = useState(current.value);
	useValueChange(current.value, (value) => {
		if (value === committed) return;
		setCommitted(value);
		setDraft(valueToDraft(value));
	});

	const parsed = parseLocaleNumber(draft, field.decimals);
	const isUnreadable = Number.isNaN(parsed);

	function commit() {
		if (isUnreadable) return;
		if (parsed === null) {
			if (current.value !== null) {
				setCommitted(null);
				onClear();
			}
			return;
		}
		if (parsed === current.value) return;
		setCommitted(parsed);
		onApply({
			kind: "number",
			key: field.key,
			operator: "equals",
			value: parsed,
		});
	}

	// Unreadable text is `NaN`, which differs from each value.
	usePanelDraft({ isEdited: () => parsed !== current.value, commit });

	// ArrowLeft → onBack isn't wired here on purpose. See `range.tsx`
	// for the rationale — same issue applies.
	return (
		<div className="flex flex-col gap-2 p-2">
			<NumberInput
				// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
				autoFocus={autoFocus}
				aria-label={field.label}
				aria-invalid={isUnreadable ? true : undefined}
				value={draft}
				prefix="="
				suffix={unitSymbol(field.unit)}
				placeholder={t`exact value`}
				onChange={(event) => setDraft(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						commit();
					}
				}}
				onBlur={commit}
			/>
			{current.value !== null && (
				<Button
					type="button"
					variant="ghost"
					size="xs"
					// The press must not blur the input, because a blur applies the draft.
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => {
						setCommitted(null);
						setDraft("");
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

function NumberLabel({
	field,
	entry,
}: KindLabelProps<"number", number | null, NumberFieldExt>) {
	// `<FloatValue>` owns the null fallback, tabular-nums + formatFloat
	// composition, and the optional muted operator prefix — same render
	// path as the column cell. The `=` echoes the visible glyph in
	// `<NumberInput prefix="=">` so the pill mirrors the panel.
	return (
		<FloatValue
			value={entry.value}
			decimals={field.decimals}
			unit={field.unit}
			prefix="="
		/>
	);
}

export const numberUiHandler: UiKindHandler<
	"number",
	number | null,
	NumberFieldExt
> = {
	kind: "number",
	defaultOperator: "equals",
	operators: [{ value: "equals", label: msg`=` }],
	emptyValue: () => null,
	Panel: NumberPanel,
	Label: NumberLabel,
};
