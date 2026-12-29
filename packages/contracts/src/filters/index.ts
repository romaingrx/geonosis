// Each kind has one handler in `@geonosis/ui`. A new or changed kind fails its
// type check until the handler follows.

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
