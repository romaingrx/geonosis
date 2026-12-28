import type { FilterKind, ValueOf } from "@geonosis/contracts/filters";
import { booleanUiHandler } from "./boolean";
import { dateUiHandler } from "./date";
import { dateRangeUiHandler } from "./date-range";
import { multiOptionUiHandler } from "./multi-option";
import { numberUiHandler } from "./number";
import { rangeUiHandler } from "./range";
import { textUiHandler } from "./text";
import type { UiFilterFieldBase, UiKindHandler } from "./types";

const HANDLERS = {
	multiOption: multiOptionUiHandler,
	text: textUiHandler,
	number: numberUiHandler,
	date: dateUiHandler,
	dateRange: dateRangeUiHandler,
	range: rangeUiHandler,
	boolean: booleanUiHandler,
} as const satisfies Record<FilterKind, unknown>;

/** The field extension of each kind, read from its handler. The handler
 *  file is the single source of truth for the extension type. */
type ExtOf<K extends FilterKind> =
	(typeof HANDLERS)[K] extends UiKindHandler<K, ValueOf<K>, infer E>
		? E
		: never;

/**
 * Per-kind UI handlers (Panel + Label + operators + emptyValue). A mapped
 * type over `FilterKind`, so an index with a generic `K` gives
 * `UiKindHandler<K, ValueOf<K>, ExtOf<K>>` with no cast at the dispatch
 * sites (TypeScript PR 47109). The annotation also checks each handler
 * against the value type of its kind in `@geonosis/contracts/filters`. The
 * `satisfies` on `HANDLERS` rejects a missing or an extra kind.
 */
type HandlerMap = {
	[K in FilterKind]: UiKindHandler<K, ValueOf<K>, ExtOf<K>>;
};

const REGISTRY: HandlerMap = HANDLERS;

/** Existential — the actual union of every registered handler. Use
 *  this whenever a function iterates handlers without per-kind
 *  narrowing; per-kind sites get exact types via
 *  `HandlerMap[K]` / `getUiKindHandler<K>`. */
export type AnyUiKindHandler = HandlerMap[FilterKind];

/**
 * The field of the kind *K*. The third generic of its handler
 * (`TFieldExt`) adds the extension props, so `multiOption` carries
 * `MultiOptionFieldExt` and `text` carries only the base shape. A kind's
 * extension type lives only in its handler file.
 */
export type UiFilterFieldOf<K extends FilterKind> = UiFilterFieldBase & {
	kind: K;
} & ExtOf<K>;

export type UiFilterField = {
	[K in FilterKind]: UiFilterFieldOf<K>;
}[FilterKind];

/** The handler of *kind*. */
export function getUiKindHandler<K extends FilterKind>(kind: K): HandlerMap[K] {
	return REGISTRY[kind];
}

/** Iterate every registered handler — used by helpers that need to
 *  build per-kind tables (e.g. the OPERATORS map). */
export function forEachUiKindHandler(
	fn: (handler: AnyUiKindHandler) => void,
): void {
	for (const handler of Object.values(
		REGISTRY,
	) as ReadonlyArray<AnyUiKindHandler>) {
		fn(handler);
	}
}

// Re-export contract types so the rest of the package keeps a single
// import surface (`./types`, `./kinds`, etc.).
export type { FilterKind } from "@geonosis/contracts/filters";
export type {
	FilterOperatorOption,
	OptionPillRenderer,
	OptionRowRenderer,
	UiFilterOption,
} from "./types";
