import { t } from "@lingui/core/macro";
import { useRef, useState } from "react";
import {
	PopoverSheet,
	PopoverSheetContent,
	PopoverSheetHandle,
	PopoverSheetTrigger,
} from "../../components/popover-sheet";
import { FilterIcon } from "../../icons";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import { labelTooltip } from "../core/trigger-tooltip";
import { MissingFilterFieldError } from "./errors";
import { type FieldPanelHandle, FieldPicker } from "./field-picker";
import { FilterValuePanel } from "./filter-value-panel";
import { emptyStateFor, removeFilterState, upsertFilterState } from "./state";
import type { DataTableFilterProps, FilterState } from "./types";

/**
 * Linear-style filter trigger. A funnel button opens a popover with the
 * field picker. Hovering or pressing a field opens a second popover to
 * the right of that row, with the value panel of the field (per kind,
 * from `./kinds/`). The value panel renders inside the field popover, so
 * Base UI nests them: Escape and an outside press close the value panel
 * first.
 *
 * The pill row (`<ActiveFilters>`) is a sibling, not a child, of
 * this component — callers render it wherever they want the applied
 * filters to surface (typically below tabs / above the table).
 */
export function DataTableFilter({
	fields,
	state,
	onChange,
	open,
	onOpenChange,
	tooltip,
	clearAll,
	triggerLabel,
	className,
	triggerSlot,
}: DataTableFilterProps) {
	const resolvedTriggerLabel = triggerLabel ?? t`Filter`;
	const [panel] = useState<FieldPanelHandle>(
		() => new PopoverSheetHandle<string>(),
	);
	const searchRef = useRef<HTMLInputElement>(null);
	// A panel focuses its input when it opens, so the focus alone does not
	// say that a person types there.
	const isEdited = useRef(false);

	function close() {
		onOpenChange(false);
	}

	function upsert(next: FilterState) {
		onChange(upsertFilterState(state, next));
	}

	function remove(fieldKey: string) {
		onChange(removeFilterState(state, fieldKey));
	}

	const hasActive = state.length > 0;

	// No active-state indicator on the trigger — the pills row already
	// materialises whenever a filter is applied, so a dot would only
	// duplicate that signal.
	// The trigger shows its label, so a first-time user finds the filter.
	const trigger = triggerSlot ?? (
		<Button
			type="button"
			variant="ghost"
			size="sm"
			className={cn(
				"h-7 px-2 text-muted-foreground hover:text-foreground",
				className,
			)}
		>
			<FilterIcon />
			{resolvedTriggerLabel}
		</Button>
	);

	const wrapTrigger = tooltip ?? labelTooltip(resolvedTriggerLabel);

	return (
		<PopoverSheet open={open} onOpenChange={onOpenChange} modal={false}>
			{wrapTrigger(<PopoverSheetTrigger render={trigger} />)}
			<PopoverSheetContent
				title={resolvedTriggerLabel}
				align="end"
				className="w-64 overflow-hidden p-0"
			>
				<FieldPicker
					fields={fields}
					state={state}
					panel={panel}
					searchRef={searchRef}
					clearAll={hasActive ? clearAll : undefined}
				/>
				<PopoverSheet<string>
					handle={panel}
					modal={false}
					onOpenChange={(next, details) => {
						const input = document.querySelector<HTMLElement>(
							"[data-slot=data-table-filter-sub] :focus",
						);
						// A pointer that only crosses another field must not take the
						// panel from a person who types in it.
						const isTyping = input !== null && isEdited.current;
						// Base UI closes the panel when the pointer leaves a hovered
						// row, also after a press inside the panel, and on a second
						// press on the row. Keep the panel and its input open.
						if (
							(details.reason === "trigger-hover" && (!next || isTyping)) ||
							(details.reason === "trigger-press" && !next)
						) {
							details.cancel();
							return;
						}
						isEdited.current = false;
						// The input that another field replaces gets no blur, so blur it
						// here to apply its draft.
						if (next) input?.blur();
					}}
				>
					{({ payload }) => {
						if (payload === undefined) return null;
						const field = fields.find((f) => f.key === payload);
						if (!field) throw new MissingFilterFieldError(payload);
						return (
							<PopoverSheetContent
								title={field.label}
								visibleTitle
								side="right"
								align="start"
								sideOffset={8}
								data-slot="data-table-filter-sub"
								className="w-64 overflow-hidden p-0"
								initialFocus={false}
								finalFocus={searchRef}
							>
								<div
									className="contents"
									onInput={() => {
										isEdited.current = true;
									}}
								>
									<FilterValuePanel
										key={field.key}
										field={field}
										current={
											state.find((s) => s.key === field.key) ??
											emptyStateFor(field)
										}
										onCommit={upsert}
										onApply={(next) => {
											upsert(next);
											close();
										}}
										onClear={() => {
											remove(field.key);
											close();
										}}
										onBack={() => panel.close()}
									/>
								</div>
							</PopoverSheetContent>
						);
					}}
				</PopoverSheet>
			</PopoverSheetContent>
		</PopoverSheet>
	);
}
