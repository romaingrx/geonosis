import { Toolbar } from "@base-ui/react/toolbar";
import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import { type ReactNode, useId } from "react";
import { ItemMenus } from "../../components/action-menu";
import { IconButton } from "../../components/icon-button";
import { Text } from "../../components/text";
import { CreateIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { Skeleton } from "../../ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { INVALID_VIEW_REASON, ViewsLoadError } from "./views-load-error";

export interface ViewTabItem {
	id: string;
	name: string;
	description?: string;
	/** Payload from a newer app version — chip renders non-applicable
	 *  (no onSelect), context menu still reachable. */
	invalid?: boolean;
	/** Kbd digit hint shown in the tooltip (caller assigns 2-9). */
	shortcut?: number;
}

export interface ViewTabsProps {
	items: ReadonlyArray<ViewTabItem>;
	/** Active saved view; undefined + `allActive` highlights the "all" chip. */
	activeId?: string;
	allLabel: string;
	allActive: boolean;
	/** Kbd hint for the all chip (typically 1). */
	allShortcut?: number;
	onSelectAll: () => void;
	onSelect: (id: string) => void;
	/** Trailing icon-only "+" create button; omitted → button hidden. */
	onCreate?: () => void;
	/** Right-click context-menu items per chip (rendered inside
	 *  `ActionMenuContent`). Omit → no context menu. A chip whose items
	 *  are null opens no menu, but still blocks the browser menu. */
	itemMenu?: (item: ViewTabItem) => ReactNode;
	/** Extra tooltip block under name/description (the filter readout). */
	itemSummary?: (item: ViewTabItem) => ReactNode;
	isLoading?: boolean;
	/** Render the inline error state after the all chip. */
	error?: boolean;
	onRetry?: () => void;
	/** Slot after the create button (the overflow / all-views menu). */
	trailing?: ReactNode;
	className?: string;
}

/**
 * Linear-style row of saved-view tab chips rendered above the filter
 * pills (`All issues | Active | Backlog | +`). The all-chip is always
 * first; saved views follow, then the optional create button and the
 * `trailing` slot. The row scrolls horizontally when chips overflow.
 *
 * Chips are toggles-that-navigate: `aria-pressed` marks the open view
 * but clicking always calls `onSelect` — the caller owns no-op
 * guarding. Entity-agnostic by design: what a view payload means, how
 * `activeId` derives, and which context-menu actions each chip offers
 * all belong to the connected caller.
 *
 * The all-chip sits flush at the row's left edge — its active
 * background shares the rail with the filter-pills row directly below
 * (also flush). No negative-margin bleed: the headerless list
 * container clips on `overflow-hidden`, so a hung ghost chip would have
 * its rounded left edge cropped at the rail.
 */
export function ViewTabs({
	items,
	activeId,
	allLabel,
	allActive,
	allShortcut,
	onSelectAll,
	onSelect,
	onCreate,
	itemMenu,
	itemSummary,
	isLoading = false,
	error = false,
	onRetry,
	trailing,
	className,
}: ViewTabsProps) {
	return (
		<div
			data-slot="view-tabs"
			className={cn("flex items-center gap-1 overflow-x-strip", className)}
		>
			<Toolbar.Root
				aria-label={t`Saved views`}
				className="flex items-center gap-1"
			>
				<ViewTabChip
					label={allLabel}
					active={allActive}
					tooltip={
						<ChipTooltip title={t`Open ${allLabel}`} shortcut={allShortcut} />
					}
					shortcut={allShortcut}
					onSelect={onSelectAll}
				/>
				<TabChips
					items={items}
					activeId={activeId}
					itemMenu={itemMenu}
					itemSummary={itemSummary}
					isLoading={isLoading}
					error={error}
					onSelect={onSelect}
				/>
			</Toolbar.Root>
			{!isLoading && error && (
				<ViewsLoadError onRetry={onRetry} className="shrink-0" />
			)}
			{(onCreate !== undefined || trailing) && (
				<div
					data-slot="view-tabs-actions"
					className="ml-1 flex shrink-0 items-center gap-1"
				>
					{onCreate && <CreateTabButton onCreate={onCreate} />}
					{trailing}
				</div>
			)}
		</div>
	);
}

function TabChips({
	items,
	activeId,
	itemMenu,
	itemSummary,
	isLoading,
	error,
	onSelect,
}: {
	items: ReadonlyArray<ViewTabItem>;
	activeId: string | undefined;
	itemMenu: ((item: ViewTabItem) => ReactNode) | undefined;
	itemSummary: ((item: ViewTabItem) => ReactNode) | undefined;
	isLoading: boolean;
	error: boolean;
	onSelect: (id: string) => void;
}) {
	if (isLoading) return <LoadingChips />;
	if (error) return null;
	const chips = items.map((item) => (
		<ItemChip
			key={item.id}
			item={item}
			active={item.id === activeId}
			summary={itemSummary?.(item)}
			onSelect={() => onSelect(item.id)}
		/>
	));
	if (!itemMenu) return chips;
	return (
		<ItemMenus
			items={items}
			getId={(item) => item.id}
			title={(item) => item.name}
			actions={itemMenu}
			contextMenu={{
				trigger: <div className="contents" />,
				idAttribute: "data-view-id",
			}}
		>
			{chips}
		</ItemMenus>
	);
}

function ItemChip({
	item,
	active,
	summary,
	onSelect,
}: {
	item: ViewTabItem;
	active: boolean;
	summary: ReactNode;
	onSelect: () => void;
}) {
	if (item.invalid) {
		const reason = i18n._(INVALID_VIEW_REASON);
		return (
			<ViewTabChip
				label={item.name}
				active={active}
				invalid
				viewId={item.id}
				tooltip={reason}
				description={reason}
				onSelect={onSelect}
			/>
		);
	}
	const hasSummary = summary != null && summary !== false;
	return (
		<ViewTabChip
			label={item.name}
			active={active}
			viewId={item.id}
			tooltip={
				<ChipTooltip
					title={t`Open ${item.name}`}
					shortcut={item.shortcut}
					description={item.description}
					summary={summary}
				/>
			}
			description={
				item.description || hasSummary ? (
					<>
						{item.description && <p>{item.description}</p>}
						{summary}
					</>
				) : undefined
			}
			shortcut={item.shortcut}
			onSelect={onSelect}
		/>
	);
}

/**
 * One tab chip, with a tooltip. Invalid chips stay enabled (a disabled
 * button would swallow the hover tooltip and the right-click) but no-op
 * on click.
 */
function ViewTabChip({
	label,
	active,
	invalid = false,
	viewId,
	tooltip,
	description,
	shortcut,
	onSelect,
}: {
	label: string;
	active: boolean;
	invalid?: boolean;
	/** The saved view, for the context menu of `TabChips`. */
	viewId?: string;
	tooltip: ReactNode;
	/** The tooltip text that the chip label does not give. */
	description?: ReactNode;
	shortcut?: number;
	onSelect: () => void;
}) {
	const descriptionId = useId();
	const chip = (
		<Toolbar.Button
			render={
				<Button
					type="button"
					variant="ghost"
					size="xs"
					data-slot="view-tab"
					data-view-id={viewId}
					data-active={active || undefined}
					data-invalid={invalid || undefined}
					aria-pressed={active}
					aria-disabled={invalid || undefined}
					aria-describedby={description ? descriptionId : undefined}
					aria-keyshortcuts={shortcut?.toString()}
					onClick={invalid ? undefined : onSelect}
					className={cn(
						"h-7 rounded-full border px-3",
						textVariants({
							size: "inherit",
							weight: active ? "medium" : "normal",
						}),
						active
							? "bg-muted text-foreground"
							: "border-border/60 text-muted-foreground hover:text-foreground",
						invalid && "opacity-50",
					)}
				/>
			}
		>
			<span className="max-w-40 truncate">{label}</span>
		</Toolbar.Button>
	);

	return (
		<>
			<Tooltip>
				<TooltipTrigger render={chip} />
				<TooltipContent>{tooltip}</TooltipContent>
			</Tooltip>
			{description && (
				// A Base UI tooltip gives a screen reader nothing. `aria-describedby`
				// still reads this `aria-hidden` text, and browse mode skips it.
				// `sr-only` keeps the layout, so the text of the flex items of a
				// summary reads with spaces between them.
				<div id={descriptionId} aria-hidden="true" className="sr-only">
					{description}
				</div>
			)}
		</>
	);
}

function ChipTooltip({
	title,
	shortcut,
	description,
	summary,
}: {
	title: string;
	shortcut?: number;
	description?: string;
	summary?: ReactNode;
}) {
	return (
		<div className="flex max-w-64 flex-col gap-1">
			<div className="flex items-center justify-between gap-3">
				<Text as="span" size="inherit" weight="medium">
					{title}
				</Text>
				{shortcut !== undefined && <Kbd>{shortcut}</Kbd>}
			</div>
			{description && <p className="text-muted-foreground">{description}</p>}
			{summary}
		</div>
	);
}

function CreateTabButton({ onCreate }: { onCreate: () => void }) {
	return (
		<IconButton
			label={t`New view`}
			data-slot="view-tabs-create"
			onClick={onCreate}
			className="text-muted-foreground hover:text-foreground"
		>
			<CreateIcon />
		</IconButton>
	);
}

export const VIEW_TAB_SKELETON_WIDTHS = ["w-20", "w-16"] as const;

function LoadingChips() {
	return (
		<div
			data-slot="view-tabs-loading"
			aria-hidden="true"
			className="flex items-center gap-1"
		>
			{VIEW_TAB_SKELETON_WIDTHS.map((width) => (
				<Skeleton
					key={width}
					className={cn("h-7 shrink-0 rounded-full", width)}
				/>
			))}
		</div>
	);
}
