import type { FilterOperator } from "@geonosis/contracts/filters";
import type { MessageDescriptor } from "@lingui/core";
import type { ComponentType, ReactNode } from "react";
import type { IconLike } from "../../../icons/types";

/**
 * Static, kind-agnostic data on every filter field. Per-kind data
 * (options, counts, search hooks, custom renderers) lives in each
 * handler's `*FieldExt` type and gets intersected onto the base via
 * the third generic on `UiKindHandler`.
 */
export interface UiFilterFieldBase {
	key: string;
	label: string;
	icon?: IconLike;
	/** Optional group heading for the field picker. Fields sharing
	 *  a `group` cluster under a single heading; ungrouped fields render
	 *  as a flat list. Used by action metrics to cluster ~25 chips by
	 *  category. */
	group?: string;
	/** Extra search terms folded into the field picker's search match,
	 *  alongside the visible `label` and the `group` heading. Opaque,
	 *  kind-agnostic — metric filters pass the metric's category + unit so
	 *  the picker finds a chip by category title, not just its name. */
	keywords?: string[];
	/** Optional descriptive node rendered at the top of the field's value
	 *  panel (above the per-kind editor). Opaque — metric filters pass a
	 *  name + description block so opening the filter explains what the
	 *  field measures. Kind-agnostic: range, boolean, etc. all get it. */
	description?: ReactNode;
}

/** One row in an option / multiOption picker. Static metadata only —
 *  per-render concerns (loading, search, render slots) live on the
 *  field, not the option. Generic over `TValue` so a future branded
 *  filter (`UserId & string`, …) can narrow without rewriting. */
export interface UiFilterOption<TValue extends string = string> {
	value: TValue;
	label: string;
	icon?: IconLike;
	iconClassName?: string;
}

/** Operator entry surfaced to `<OperatorPicker>`. Labels are `msg`
 *  descriptors (module-scope registries evaluate once, before any
 *  locale is active) resolved via `i18n._` at render time. */
export interface FilterOperatorOption {
	value: FilterOperator;
	label: MessageDescriptor;
}

/**
 * Renderer slot for one row inside `multiOption` pickers.
 * Returns just the content; the Panel keeps owning the `<ComboboxItem>`
 * wrapper, the checkbox, and the count badge — slot only swaps
 * what's between them. Reserved for cases where the row needs more
 * than `icon + label` (e.g. user avatars, color swatches, badge
 * variants).
 */
export type OptionRowRenderer = (
	option: UiFilterOption,
	ctx: { isSelected: boolean },
) => ReactNode;

/**
 * Renderer slot for a single value inside an active-filter pill, called
 * once per selected value. The default renders `option.label` from the
 * `options` lookup.
 */
export type OptionPillRenderer = (value: string) => ReactNode;

/**
 * Per-kind UI behavior bundle. Generic over `K` (kind literal),
 * `TValue` (value shape for the kind), and `TFieldExt` (extension
 * props the kind's Panel reads off `field` — `MultiOptionFieldExt`,
 * `DateRangeFieldExt`, …). Each handler pins all three at its
 * definition site:
 *
 *     const multiOptionUiHandler: UiKindHandler<
 *         "multiOption", readonly string[], MultiOptionFieldExt
 *     > = { … };
 *
 * `TFieldExt` defaults to `unknown` so kinds without runtime extensions
 * (today: `text`, `number`, `date`) keep their two-generic call sites.
 *
 * `K extends string` (not `K extends FilterKind`) lets handler files
 * declare themselves with their own literal independently of the
 * registry. `./index.ts` checks each handler against the kind
 * contract from `@geonosis/contracts/filters`.
 */
export interface UiKindHandler<K extends string, TValue, TFieldExt = unknown> {
	readonly kind: K;
	readonly defaultOperator: FilterOperator;
	readonly operators: ReadonlyArray<FilterOperatorOption>;
	/** Initial `FilterState.value` for a fresh field. */
	emptyValue(): TValue;
	/** `value` in the shape of `operator`, or `null` when the user must
	 *  pick a new value first. A kind with two or more operators must
	 *  have it. */
	withOperator?(value: TValue, operator: FilterOperator): TValue | null;
	Panel: ComponentType<KindPanelProps<K, TValue, TFieldExt>>;
	Label: ComponentType<KindLabelProps<K, TValue, TFieldExt>>;
}

/**
 * Props the value panel for a kind receives. The `current` value and
 * both commit callbacks are typed exactly to the kind's value type —
 * `OptionPanel` never sees a `string[]`, `MultiOptionPanel` never sees
 * a `string`. The `field` is narrowed to the kind's own field shape
 * (`UiFilterFieldBase & { kind: K } & TFieldExt`) so each Panel reads
 * its extensions directly off `field` without further casts.
 *
 * Two distinct commit callbacks let each panel choose its own close
 * semantics:
 *   - `onCommit(next)` updates the filter state without dismissing the
 *     popover. Use for live, in-progress edits (multiOption toggles,
 *     building a dateRange between two clicks).
 *   - `onApply(next)` commits AND dismisses the popover. Use when the
 *     user has finalised a value (yes / no click, full
 *     dateRange picked, Enter pressed in a text input).
 *
 * Container code wires `onApply → setOpen(false)`; panels never call
 * the popover close handler directly.
 */
export interface KindPanelProps<K extends string, TValue, TFieldExt = unknown> {
	field: UiFilterFieldBase & { kind: K } & TFieldExt;
	current: KindFilterState<K, TValue>;
	onCommit: (next: KindFilterState<K, TValue>) => void;
	onApply: (next: KindFilterState<K, TValue>) => void;
	onClear: () => void;
	/** Some kinds let ArrowLeft jump back to the field picker; kinds
	 *  that don't (e.g. the calendar) can ignore this. */
	onBack: () => void;
}

/** Props the active-pill label component receives. Same per-kind
 *  field narrowing as `KindPanelProps` so labels can reach for
 *  extensions like `field.renderPill` directly. */
export interface KindLabelProps<K extends string, TValue, TFieldExt = unknown> {
	field: UiFilterFieldBase & { kind: K } & TFieldExt;
	entry: KindFilterState<K, TValue>;
}

/** Per-kind discriminated runtime entry — same shape as
 *  `FilterStateOf<K>` from `@geonosis/contracts/filters`, but with
 *  `K extends string` so handler files can pin K to their own
 *  literal instead of being constrained to the contract's union. */
interface KindFilterState<K extends string, TValue> {
	kind: K;
	key: string;
	operator: FilterOperator;
	value: TValue;
}
