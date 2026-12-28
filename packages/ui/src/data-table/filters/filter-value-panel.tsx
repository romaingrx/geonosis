import { getUiKindHandler, type UiFilterFieldOf } from "./kinds";
import type {
	FilterKind,
	FilterState,
	FilterStateOf,
	UiFilterField,
} from "./types";

/**
 * Single dispatcher for all filter-value editors. Looks up the
 * registered handler for `field.kind` and renders its `Panel`.
 * Adding a new kind: register a handler in `./kinds/` — no edits
 * here. Type narrowing flows through the kind generic so each panel
 * receives `current: FilterStateOf<kind>` (e.g. `OptionPanel`'s
 * `current.value` is `string`, never `string | string[]`).
 *
 * Two distinct commit callbacks let each panel pick its close
 * semantics — see `KindPanelProps` in `./kinds/types.ts`. The
 * container is responsible for translating `onApply` into a popover
 * dismiss; this dispatcher is purely structural.
 */
export function FilterValuePanel({
	field,
	current,
	onCommit,
	onApply,
	onClear,
	onBack,
}: {
	field: UiFilterField;
	current: FilterState;
	onCommit: (next: FilterState) => void;
	onApply: (next: FilterState) => void;
	onClear: () => void;
	onBack: () => void;
}) {
	return (
		<>
			{field.description != null && (
				<div className="border-b px-3 py-2.5">{field.description}</div>
			)}
			<KindPanelDispatch
				kind={field.kind}
				field={field}
				current={current}
				onCommit={onCommit}
				onApply={onApply}
				onClear={onClear}
				onBack={onBack}
			/>
		</>
	);
}

/**
 * Generic over the kind, so `getUiKindHandler(kind).Panel` takes the
 * props of that kind.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- K ties the handler of the kind to the casts in the body
function KindPanelDispatch<K extends FilterKind>({
	kind,
	field,
	current,
	onCommit,
	onApply,
	onClear,
	onBack,
}: {
	kind: K;
	field: UiFilterField;
	current: FilterState;
	onCommit: (next: FilterState) => void;
	onApply: (next: FilterState) => void;
	onClear: () => void;
	onBack: () => void;
}) {
	if (current.kind !== kind) {
		// Filter state's kind must agree with the field's kind — every
		// upsert path enforces it. Hitting this branch means a feature
		// spec swapped a key's kind without resetting URL state. Fail
		// loud so the discrepancy is visible in dev/CI.
		throw new Error(
			`Filter state kind drifted from field kind: ${current.kind} vs ${kind}`,
		);
	}
	const handler = getUiKindHandler(kind);
	const Panel = handler.Panel;
	return (
		<Panel
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the caller passes `kind = field.kind`.
			field={field as UiFilterFieldOf<K>}
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the check above compares the kinds.
			current={current as FilterStateOf<K>}
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the callback takes each `FilterState`.
			onCommit={onCommit as (next: FilterStateOf<K>) => void}
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the callback takes each `FilterState`.
			onApply={onApply as (next: FilterStateOf<K>) => void}
			onClear={onClear}
			onBack={onBack}
		/>
	);
}
