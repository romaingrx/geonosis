import { getUiKindHandler } from "./kinds";
import type {
	FilterKind,
	FilterOperator,
	FilterState,
	UiFilterField,
	ValueOf,
} from "./types";

/** Initial FilterState for a fresh field — the kind handler owns
 *  both the default operator and the empty value, so call sites
 *  never hardcode per-kind defaults. */
export function emptyStateFor(field: UiFilterField): FilterState {
	const handler = getUiKindHandler(field.kind);
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler of the kind gives the operator and the value of that kind.
	return {
		kind: field.kind,
		key: field.key,
		operator: handler.defaultOperator,
		value: handler.emptyValue(),
	} as FilterState;
}

/** `entry` under `operator`, or `null` when the user must pick a new
 *  value first. */
export function withOperator(
	entry: FilterState,
	operator: FilterOperator,
): FilterState | null {
	const value = kindWithOperator(entry.kind, entry.value, operator);
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `kindWithOperator` keeps the kind of the value.
	return value === null ? null : ({ ...entry, operator, value } as FilterState);
}

function kindWithOperator<K extends FilterKind>(
	kind: K,
	value: ValueOf<K>,
	operator: FilterOperator,
): ValueOf<K> | null {
	const handler = getUiKindHandler(kind);
	if (!handler.withOperator) {
		throw new Error(`The ${kind} filter kind has no withOperator`);
	}
	return handler.withOperator(value, operator);
}

/** Insert or replace the entry for `next.key` while preserving order. A
 *  pick list without a pick filters nothing, so its entry goes. */
export function upsertFilterState(
	state: ReadonlyArray<FilterState>,
	next: FilterState,
): ReadonlyArray<FilterState> {
	if (next.kind === "multiOption" && next.value.length === 0) {
		return removeFilterState(state, next.key);
	}
	const index = state.findIndex((s) => s.key === next.key);
	if (index === -1) return [...state, next];
	const replaced = state.slice();
	replaced[index] = next;
	return replaced;
}

/** Drop the entry matching `key`. */
export function removeFilterState(
	state: ReadonlyArray<FilterState>,
	key: string,
): ReadonlyArray<FilterState> {
	return state.filter((s) => s.key !== key);
}
