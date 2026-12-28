import { i18n } from "@geonosis/i18n";
import { NoValue } from "../../value/no-value";
import { UnknownFilterOperatorError } from "./errors";
import { getUiKindHandler, type UiFilterFieldOf } from "./kinds";
import { operatorsForKind } from "./operators";
import type {
	FilterKind,
	FilterOperator,
	FilterState,
	FilterStateOf,
	UiFilterField,
} from "./types";

/** Human label for a kind's operator (`"is any of"`, `"≥"`, …).
 *  Throws {@link UnknownFilterOperatorError} when the operator isn't in
 *  the kind's catalog — a mismatch means corrupt filter state. */
export function filterOperatorLabel(
	kind: UiFilterField["kind"],
	operator: FilterOperator,
): string {
	const op = operatorsForKind(kind).find((o) => o.value === operator);
	if (!op) throw new UnknownFilterOperatorError(kind, operator);
	return i18n._(op.label);
}

/**
 * Value label for a filter entry, dispatched to the kind's registered
 * `Label`. Shared by the active-filter pills and read-only summaries
 * (saved-view tooltips) so both render the exact same phrasing.
 */
export function FilterValueLabel({
	field,
	entry,
}: {
	field: UiFilterField;
	entry: FilterState;
}) {
	return <KindLabelDispatch kind={field.kind} field={field} entry={entry} />;
}

/** Generic over the kind, so each registered `Label` receives
 *  `entry: FilterStateOf<kind>`. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- K ties the handler of the kind to the casts in the body
function KindLabelDispatch<K extends FilterKind>({
	kind,
	field,
	entry,
}: {
	kind: K;
	field: UiFilterField;
	entry: FilterState;
}) {
	if (entry.kind !== kind) return <NoValue />;
	const Label = getUiKindHandler(kind).Label;
	return (
		<Label
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the caller passes `kind = field.kind`.
			field={field as UiFilterFieldOf<K>}
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the check above compares the kinds.
			entry={entry as FilterStateOf<K>}
		/>
	);
}
