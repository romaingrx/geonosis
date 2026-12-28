import { plural, t } from "@lingui/core/macro";
import {
	type ComponentProps,
	forwardRef,
	type ReactNode,
	useState,
} from "react";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuTrigger,
} from "../../components/action-menu";
import {
	PopoverSheet,
	PopoverSheetContent,
	PopoverSheetTrigger,
} from "../../components/popover-sheet";
import { CloseIcon } from "../../icons/core";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { MissingFilterFieldError } from "./errors";
import { FieldPicker } from "./field-picker";
import { FilterValuePanel } from "./filter-value-panel";
import { FilterValueLabel, filterOperatorLabel } from "./labels";
import { OperatorPicker } from "./operator-picker";
import { operatorsForKind } from "./operators";
import {
	emptyStateFor,
	removeFilterState,
	upsertFilterState,
	withOperator,
} from "./state";
import type { FilterOperator, FilterState, UiFilterField } from "./types";

/**
 * Linear-style three-token pill row. Each pill renders three
 * independently-triggered segments (`field | operator | value`) plus
 * a trailing × clear:
 *
 *   - field token    → opens a popover with `<FieldPicker>` to switch
 *                      the filter dimension. Picking a *different* field
 *                      swaps the popover content in place to its
 *                      `<FilterValuePanel>` — no commit until a value is
 *                      chosen, so abandoning the swap (Esc / outside
 *                      click) leaves the original filter intact.
 *   - operator token → opens an `<OperatorPicker>`. Renders as a static
 *                      label when the kind has only one operator (i.e.
 *                      nothing to switch to).
 *   - value token    → opens the same `<FilterValuePanel>` the main
 *                      trigger uses to edit the current value.
 *
 * The split is structural prep for multi-operator kinds — when a kind
 * grows a second operator (e.g. `isNoneOf` for `multiOption`), the operator
 * token already has a dedicated edit affordance.
 *
 * The pill row takes the same `state + onChange` contract as
 * `<DataTableFilter>`; both read from the same shape, both upsert /
 * remove via the same `onChange([next…])` call. Call sites don't juggle
 * two separate state models for "adding" vs "editing".
 */
export function ActiveFilters({
	fields,
	state,
	onChange,
	clearAll,
}: {
	fields: ReadonlyArray<UiFilterField>;
	state: ReadonlyArray<FilterState>;
	onChange: (state: ReadonlyArray<FilterState>) => void;
	/** Trailing control that clears the whole row. A slot, because the
	 *  app binds it to a command and this subsystem cannot import one. */
	clearAll?: ReactNode;
}) {
	if (state.length === 0) return null;

	function upsert(next: FilterState) {
		onChange(upsertFilterState(state, next));
	}

	function remove(fieldKey: string) {
		onChange(removeFilterState(state, fieldKey));
	}

	function applySwitch(oldKey: string, newEntry: FilterState) {
		onChange(upsertFilterState(removeFilterState(state, oldKey), newEntry));
	}

	return (
		<section
			data-slot="active-filters"
			aria-label={plural(state.length, {
				one: "# active filter",
				other: "# active filters",
			})}
			className="flex flex-wrap items-center gap-2"
		>
			{state.map((entry) => {
				const field = fields.find((f) => f.key === entry.key);
				if (!field) throw new MissingFilterFieldError(entry.key);
				return (
					<ActivePill
						key={entry.key}
						fields={fields}
						state={state}
						field={field}
						entry={entry}
						onCommit={upsert}
						onSwitchTo={(newEntry) => applySwitch(entry.key, newEntry)}
						onClear={() => remove(entry.key)}
					/>
				);
			})}
			{clearAll}
		</section>
	);
}

function ActivePill({
	fields,
	state,
	field,
	entry,
	onCommit,
	onSwitchTo,
	onClear,
}: {
	fields: ReadonlyArray<UiFilterField>;
	state: ReadonlyArray<FilterState>;
	field: UiFilterField;
	entry: FilterState;
	onCommit: (next: FilterState) => void;
	onSwitchTo: (newEntry: FilterState) => void;
	onClear: () => void;
}) {
	const [fieldOpen, setFieldOpen] = useState(false);
	const [valueOpen, setValueOpen] = useState(false);
	// An operator that needs a new value opens the value panel under that
	// operator. The URL keeps the old filter until the user picks a value.
	const [pendingOperator, setPendingOperator] = useState<FilterOperator | null>(
		null,
	);
	// Two-step field switch: pick new field → see *that* field's value
	// panel inside the same popover → commit. Swapping content within
	// the field popover (instead of opening a separate value popover)
	// avoids a dismiss race between two non-modal popovers that mount
	// and unmount in the same React commit, and keeps the
	// popover anchored to the field segment for the whole flow.
	const [pendingField, setPendingField] = useState<UiFilterField | null>(null);

	const Icon = field.icon;
	const opLabel = filterOperatorLabel(field.kind, entry.operator);
	const valueLabel = <FilterValueLabel field={field} entry={entry} />;
	// Show the operator token as a static label when there's only one
	// operator for the kind — the popover would otherwise render a single
	// no-op row.
	const canPickOperator = operatorsForKind(field.kind).length >= 2;

	function onFieldPopoverOpenChange(open: boolean) {
		setFieldOpen(open);
		// Closing the popover (outside-click, Esc, toggle) cancels any
		// in-flight switch — the original entry stays committed.
		if (!open) setPendingField(null);
	}

	function onFieldPicked(next: UiFilterField) {
		if (next.key === field.key) {
			setFieldOpen(false);
			return;
		}
		// Picking a field that's already actively filtered would collapse
		// two pills into one. Drop the originating entry and let the
		// existing pill keep its filter — no value-panel hop needed.
		const targetActive = state.some((s) => s.key === next.key);
		if (targetActive) {
			onClear();
			setFieldOpen(false);
			return;
		}
		setPendingField(next);
	}

	function onPickOperator(operator: FilterOperator) {
		const next = withOperator(entry, operator);
		if (next) {
			onCommit(next);
			return;
		}
		setPendingOperator(operator);
		setValueOpen(true);
	}

	function onValuePopoverOpenChange(open: boolean) {
		setValueOpen(open);
		if (!open) setPendingOperator(null);
	}

	function onSwitchCommit(nextEntry: FilterState) {
		onSwitchTo(nextEntry);
		setPendingField(null);
		setFieldOpen(false);
	}

	return (
		<div
			data-slot="active-filter-pill"
			className="inline-flex h-7 max-w-full items-stretch rounded-md border bg-background whitespace-nowrap shadow-sm"
		>
			<PopoverSheet
				open={fieldOpen}
				onOpenChange={onFieldPopoverOpenChange}
				modal={false}
			>
				<PopoverSheetTrigger
					render={
						<PillSegment
							className="rounded-l-md"
							aria-label={t`${field.label} field`}
						/>
					}
				>
					{Icon && <Icon className="size-3 shrink-0 text-muted-foreground" />}
					<span className="truncate text-muted-foreground">{field.label}</span>
				</PopoverSheetTrigger>
				<PopoverSheetContent
					title={pendingField?.label ?? t`Filter`}
					visibleTitle={pendingField !== null}
					align="start"
					sideOffset={4}
					className="w-64 overflow-hidden p-0"
				>
					{pendingField ? (
						<FilterValuePanel
							field={pendingField}
							current={emptyStateFor(pendingField)}
							onCommit={onSwitchCommit}
							onApply={onSwitchCommit}
							onClear={() => setPendingField(null)}
							onBack={() => setPendingField(null)}
						/>
					) : (
						<FieldPicker fields={fields} state={state} onPick={onFieldPicked} />
					)}
				</PopoverSheetContent>
			</PopoverSheet>
			<SegmentDivider />
			{canPickOperator ? (
				<ActionMenu modal={false}>
					<ActionMenuTrigger
						render={
							<PillSegment
								className="shrink-0"
								aria-label={t`${field.label} operator`}
							/>
						}
					>
						<span className="text-muted-foreground">{opLabel}</span>
					</ActionMenuTrigger>
					<ActionMenuContent
						title={field.label}
						align="start"
						sideOffset={4}
						className="w-40"
						// The value panel takes the focus instead.
						finalFocus={pendingOperator === null}
					>
						<OperatorPicker
							kind={field.kind}
							current={entry.operator}
							onPick={onPickOperator}
						/>
					</ActionMenuContent>
				</ActionMenu>
			) : (
				<button
					type="button"
					disabled
					aria-label={t`${field.label} operator`}
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"inline-flex shrink-0 items-center gap-1 px-2 disabled:cursor-default",
					)}
				>
					{opLabel}
				</button>
			)}
			<SegmentDivider />
			<PopoverSheet
				open={valueOpen}
				onOpenChange={onValuePopoverOpenChange}
				modal={false}
			>
				<PopoverSheetTrigger
					render={<PillSegment aria-label={t`${field.label} value`} />}
				>
					<span className="truncate text-foreground">{valueLabel}</span>
				</PopoverSheetTrigger>
				<PopoverSheetContent
					title={field.label}
					visibleTitle
					align="start"
					sideOffset={4}
					className="w-64 overflow-hidden p-0"
				>
					<FilterValuePanel
						field={field}
						current={
							pendingOperator ? { ...entry, operator: pendingOperator } : entry
						}
						onCommit={onCommit}
						onApply={(next) => {
							onCommit(next);
							onValuePopoverOpenChange(false);
						}}
						onClear={() => {
							onClear();
							onValuePopoverOpenChange(false);
						}}
						onBack={() => onValuePopoverOpenChange(false)}
					/>
				</PopoverSheetContent>
			</PopoverSheet>
			<SegmentDivider />
			<button
				type="button"
				aria-label={t`Clear ${field.label.toLowerCase()} filter`}
				onClick={onClear}
				className="inline-flex shrink-0 items-center justify-center rounded-r-md px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
			>
				<CloseIcon className="size-3" />
			</button>
		</div>
	);
}

/**
 * A single pill segment button. Spreads all props + forwards ref so a
 * popover or menu trigger `render` can merge its own handlers / ref /
 * `aria-expanded` through — required for the per-segment popups to
 * receive their trigger wiring.
 */
const PillSegment = forwardRef<HTMLButtonElement, ComponentProps<"button">>(
	function PillSegment({ className, children, ...props }, ref) {
		return (
			<button
				type="button"
				ref={ref}
				className={cn(
					textVariants({ size: "caption" }),
					"inline-flex min-w-0 items-center gap-1 px-2 transition-colors hover:bg-muted",
					className,
				)}
				{...props}
			>
				{children}
			</button>
		);
	},
);

/**
 * 1px vertical divider between pill segments. Implemented as a plain
 * span (not shadcn `<Separator orientation="vertical">`) because
 * Separator's vertical mode applies `height: 100%` which resolves to
 * `0` inside an `inline-flex items-stretch` container with no
 * explicit height. A `w-px` flex child gets cross-axis-stretched by
 * the parent's `items-stretch` directly — exactly what we need.
 */
function SegmentDivider() {
	return <span aria-hidden="true" className="w-px bg-border" />;
}
