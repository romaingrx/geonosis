import { forEachUiKindHandler } from "./kinds";
import type { FilterKind, FilterOperatorOption } from "./types";

/**
 * Per-kind operator catalogs. Derived from each kind handler's
 * declared `operators` — adding a new kind in `kinds/` flows through
 * here without edits.
 */
export const OPERATORS: Record<
	FilterKind,
	ReadonlyArray<FilterOperatorOption>
> = buildOperatorsTable();

function buildOperatorsTable(): Record<
	FilterKind,
	ReadonlyArray<FilterOperatorOption>
> {
	const table: Record<string, ReadonlyArray<FilterOperatorOption>> = {};
	forEachUiKindHandler((handler) => {
		table[handler.kind] = handler.operators;
	});
	return table;
}

export function operatorsForKind(
	kind: FilterKind,
): ReadonlyArray<FilterOperatorOption> {
	return OPERATORS[kind];
}
