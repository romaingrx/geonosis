import { i18n } from "@geonosis/i18n";
import { ActionMenuRadioGroup } from "../../components/action-menu";
import { operatorsForKind } from "./operators";
import type { FilterKind, FilterOperator } from "./types";

/**
 * The operators of a filter kind, as the radio items of the menu on the
 * operator token of a pill. Separating this from the value panel lets
 * pill tokens address three distinct edit targets — field / operator /
 * value — mirroring Linear's three-token layout. Container code skips
 * rendering this menu when `operatorsForKind(kind).length < 2` (i.e.
 * nothing to switch to); see `active-filters.tsx`.
 */
export function OperatorPicker({
	kind,
	current,
	onPick,
}: {
	kind: FilterKind;
	current: FilterOperator;
	onPick: (operator: FilterOperator) => void;
}) {
	return (
		<ActionMenuRadioGroup
			value={current}
			onValueChange={(next) => {
				if (next !== current) onPick(next);
			}}
			options={operatorsForKind(kind).map((op) => ({
				value: op.value,
				label: i18n._(op.label),
			}))}
		/>
	);
}
