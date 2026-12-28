import { t } from "@lingui/core/macro";
import type { ComponentProps } from "react";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuItem,
	ActionMenuTrigger,
} from "../../components/action-menu";
import { ChevronDownIcon, CreateIcon, ViewsIcon } from "../../icons";
import type { ShortcutChips } from "../../lib/shortcut-format";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";

export interface FilterSaveActionsProps {
	/** "Clear" (no active view) or "Reset" (revert to the active view). */
	resetLabel: string;
	onReset: () => void;
	/** Hide the reset control (e.g. invalid active payload — nothing to
	 *  revert to). */
	resetDisabled?: boolean;
	onCreateView: () => void;
	/** Registry-derived chips rendered on the "Create new view…" menu
	 *  item (`useShortcutsByScope`). */
	createShortcut?: ShortcutChips | null;
	/** When present, Save renders as a dropdown [Save to this view,
	 *  Create new view…]; absent → plain Save button firing
	 *  `onCreateView`. */
	saveToView?: { onSave: () => void; shortcut?: ShortcutChips | null };
	className?: string;
}

/**
 * Quiet Reset/Clear + Save cluster that materialises at the right end
 * of the filter row when the working filter state diverges from the
 * open view (or from "no filters"). Entity-agnostic: the caller owns
 * divergence detection and what saving means.
 */
export function FilterSaveActions({
	resetLabel,
	onReset,
	resetDisabled = false,
	onCreateView,
	createShortcut,
	saveToView,
	className,
}: FilterSaveActionsProps) {
	return (
		<div
			data-slot="filter-save-actions"
			className={cn("flex items-center gap-1", className)}
		>
			{!resetDisabled && (
				<Button
					type="button"
					variant="ghost"
					size="sm"
					data-slot="filter-save-actions-reset"
					onClick={onReset}
					className="text-muted-foreground hover:text-foreground"
				>
					{resetLabel}
				</Button>
			)}
			{saveToView ? (
				<ActionMenu>
					<ActionMenuTrigger render={<SaveButton />}>
						{t`Save`}
						<ChevronDownIcon className="text-muted-foreground" />
					</ActionMenuTrigger>
					<ActionMenuContent align="end">
						<ActionMenuItem
							icon={ViewsIcon}
							shortcut={saveToView.shortcut ?? null}
							onClick={saveToView.onSave}
						>
							{t`Save to this view`}
						</ActionMenuItem>
						<ActionMenuItem
							icon={CreateIcon}
							shortcut={createShortcut ?? null}
							onClick={onCreateView}
						>
							{t`Create new view…`}
						</ActionMenuItem>
					</ActionMenuContent>
				</ActionMenu>
			) : (
				<SaveButton onClick={onCreateView}>{t`Save`}</SaveButton>
			)}
		</div>
	);
}

/**
 * Spreads every prop through so `<ActionMenuTrigger render>` can
 * merge its trigger wiring (handlers, aria, ref) onto the button.
 */
function SaveButton({ className, ...props }: ComponentProps<typeof Button>) {
	return (
		<Button
			type="button"
			variant="outline"
			size="xs"
			data-slot="filter-save-actions-save"
			className={cn("h-7", className)}
			{...props}
		/>
	);
}
