/**
 * Cross-package filter contract. Both @geonosis/ui (filter primitives) and
 * @geonosis/logic (URL read/write) declare per-kind handlers that satisfy
 * `{ [K in FilterKind]: Handler<K, ValueOf<K>, …> }` against this map.
 *
 * Single source of truth: adding or changing a kind here forces both
 * sides to update. Drift surfaces as a TS error in both packages.
 *
 * Authored as `.d.ts` so the file is structurally type-only —
 * `export const x = 1` is a syntax error. No runtime can leak in.
 */

export type FilterOperator =
	| "is"
	| "isAnyOf"
	| "between"
	| "before"
	| "after"
	| "contains"
	| "equals";

/**
 * Bounded numeric range. Either side may be `null` to denote "open-ended"
 * (e.g. `≥ 5` is `{min: 5, max: null}`). Distinguishes "no filter" (kind
 * absent from the URL entirely) from "open lower bound" (`{min: null,
 * max: 350}`) — same trick `number` plays with `number | null`.
 */
export interface RangeValue {
	min: number | null;
	max: number | null;
}

interface KindContract {
	multiOption: readonly string[];
	text: string;
	number: number | null;
	date: string;
	dateRange: readonly [KindContract["date"], KindContract["date"]];
	range: RangeValue;
	boolean: boolean | null;
}

export type FilterKind = keyof KindContract;

export type ValueOf<K extends FilterKind> = KindContract[K];

export interface FilterStateOf<K extends FilterKind> {
	kind: K;
	key: string;
	operator: FilterOperator;
	value: ValueOf<K>;
}

export type FilterState = { [K in FilterKind]: FilterStateOf<K> }[FilterKind];

// A declaration file without this line exports every declaration.
// oxlint-disable-next-line unicorn/require-module-specifiers -- makes this file a module
export {};
