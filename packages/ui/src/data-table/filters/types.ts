import type {
	FilterKind,
	FilterOperator,
	FilterState,
	FilterStateOf,
	ValueOf,
} from "@geonosis/contracts/filters";
import type { ReactElement, ReactNode } from "react";
import type { TriggerTooltip } from "../core/trigger-tooltip";
import type { UiFilterField } from "./kinds";

/**
 * UI-level filter types consumed by the `<DataTableFilter>` root.
 *
 * The kind list and per-kind value types live in
 * `@geonosis/contracts/filters`; per-kind UI extension props
 * (`MultiOptionFieldExt`, `DateRangeFieldExt`, …) live in each
 * handler's file under `./kinds/`. `UiFilterField` is derived from
 * the registry in `./kinds/index.ts` — a discriminated union over
 * every registered kind, intersected with that kind's extension
 * type. Adding a kind = one new handler file; the union extends
 * automatically.
 */
export type { FilterKind, FilterOperator, FilterState, FilterStateOf, ValueOf };
export type { UiFilterField };
export type {
	FilterOperatorOption,
	OptionPillRenderer,
	OptionRowRenderer,
	UiFilterOption,
} from "./kinds";

/** The list value of the clear-all row of the field picker. */
export interface ClearAllItem {
	readonly clearAll: true;
}

/** Renders a `ComboboxListItem` with `value`, so the arrow keys reach it. */
export type RenderClearAll = (value: ClearAllItem) => ReactNode;

export interface DataTableFilterProps {
	fields: ReadonlyArray<UiFilterField>;
	state: ReadonlyArray<FilterState>;
	onChange: (state: ReadonlyArray<FilterState>) => void;
	/** Controlled, so that a command can open the picker. */
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Defaults to a tooltip that shows `triggerLabel`. */
	tooltip?: TriggerTooltip;
	/** Shown while a filter is active. A slot, because the app binds it
	 *  to a command. */
	clearAll?: RenderClearAll;
	triggerLabel?: string;
	className?: string;
	triggerSlot?: ReactElement;
}
