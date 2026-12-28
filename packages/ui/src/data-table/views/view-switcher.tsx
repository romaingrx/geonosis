import { Autocomplete } from "@base-ui/react/autocomplete";
import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import {
	hasMenuItems,
	ItemMenus,
	ItemMenuTrigger,
} from "../../components/action-menu";
import {
	ComboboxListEmpty,
	ComboboxListItem,
	ComboboxSearchInput,
} from "../../components/combobox";
import { IconButton } from "../../components/icon-button";
import { Infotip } from "../../components/infotip";
import { Text } from "../../components/text";
import { CheckIcon, MoreIcon, ViewsIcon } from "../../icons";
import { groupInOrder } from "../../lib/group-in-order";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	ComboboxCollection,
	ComboboxGroup,
	ComboboxLabel,
	ComboboxList,
} from "../../ui/combobox";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { Skeleton } from "../../ui/skeleton";
import { INVALID_VIEW_REASON, ViewsLoadError } from "./views-load-error";

export interface ViewSwitcherItem {
	id: string;
	name: string;
	/** Section heading the item renders under (e.g. "Presets", "My views").
	 *  Groups cluster in first-occurrence order, like the filter field picker. */
	section: string;
	/** Payload saved by a newer app version — row renders non-applicable. */
	invalid?: boolean;
}

export interface ViewSwitcherProps {
	/** Controlled, so that a command can open the switcher. */
	open: boolean;
	onOpenChange: (open: boolean) => void;
	items: ReadonlyArray<ViewSwitcherItem>;
	/** Derived-active item (current filters exactly match its payload). */
	activeId?: string;
	onSelect: (id: string) => void;
	/** Per-row menu items (rename/delete). A hover trigger on the
	 *  row's trailing edge opens them. Connected callers own the items. */
	itemActions?: (item: ViewSwitcherItem) => ReactNode;
	isLoading?: boolean;
	/** Render the error row instead of the list (short message + retry). */
	error?: boolean;
	onRetry?: () => void;
	triggerLabel?: string;
	className?: string;
}

/**
 * Linear-style saved-view switcher: an icon-only ghost trigger (with
 * the `triggerLabel` tooltip) opening a searchable list grouped by
 * `section` — used as the tabs row's end-of-row overflow menu.
 *
 * Entity-agnostic by design: the caller owns what a view payload means,
 * how `activeId` is derived, and which actions each row offers.
 */
export function ViewSwitcher({
	open,
	onOpenChange,
	items,
	activeId,
	onSelect,
	itemActions,
	isLoading = false,
	error = false,
	onRetry,
	triggerLabel = t`Views`,
	className,
}: ViewSwitcherProps) {
	function pick(item: ViewSwitcherItem) {
		if (item.invalid) return;
		onSelect(item.id);
		onOpenChange(false);
	}

	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<PopoverTrigger
				render={
					<IconButton
						label={triggerLabel}
						data-slot="view-switcher"
						className={className}
					>
						<ViewsIcon />
					</IconButton>
				}
			/>
			<PopoverContent
				align="end"
				data-slot="view-switcher-content"
				className="w-64 overflow-hidden p-0"
			>
				<ItemMenus
					items={items}
					getId={(item) => item.id}
					title={(item) => item.name}
					actions={(item) => itemActions?.(item)}
				>
					<ViewList
						items={items}
						activeId={activeId}
						itemActions={itemActions}
						isLoading={isLoading}
						error={error}
						onRetry={onRetry}
						onPick={pick}
					/>
				</ItemMenus>
			</PopoverContent>
		</Popover>
	);
}

interface ViewListProps {
	activeId: string | undefined;
	itemActions: ((item: ViewSwitcherItem) => ReactNode) | undefined;
	isLoading: boolean;
	error: boolean;
	onRetry: (() => void) | undefined;
	onPick: (item: ViewSwitcherItem) => void;
}

function ViewList({
	items,
	...body
}: ViewListProps & { items: ReadonlyArray<ViewSwitcherItem> }) {
	const { contains } = Autocomplete.useFilter();
	return (
		<Autocomplete.Root
			inline
			open
			autoHighlight="always"
			items={sectionize(items)}
			itemToStringValue={(item: ViewSwitcherItem) => item.name}
			filter={(item: ViewSwitcherItem, query: string) =>
				contains(item.name, query) || contains(item.section, query)
			}
		>
			<ComboboxSearchInput
				placeholder={t`Find view…`}
				aria-label={t`Find view`}
			/>
			<ViewListBody hasItems={items.length > 0} {...body} />
		</Autocomplete.Root>
	);
}

function ViewListBody({
	hasItems,
	activeId,
	itemActions,
	isLoading,
	error,
	onRetry,
	onPick,
}: ViewListProps & { hasItems: boolean }) {
	if (isLoading) return <LoadingRows />;
	if (error)
		return (
			<ViewsLoadError
				onRetry={onRetry}
				className="justify-between px-3 py-2.5"
			/>
		);
	if (!hasItems) return <EmptyHint />;
	return (
		<>
			<ComboboxListEmpty>{t`No views match.`}</ComboboxListEmpty>
			<ComboboxList className="max-h-[300px] overflow-x-hidden p-0">
				{(section: ViewSection) => (
					<ComboboxGroup
						key={section.heading}
						items={section.items}
						className="overflow-hidden p-1"
					>
						<ComboboxLabel
							className={textVariants({ size: "inherit", weight: "medium" })}
						>
							{section.heading}
						</ComboboxLabel>
						<ComboboxCollection>
							{(item: ViewSwitcherItem) => (
								<ViewRow
									key={item.id}
									item={item}
									active={item.id === activeId}
									hasActions={hasMenuItems(itemActions?.(item))}
									onPick={onPick}
								/>
							)}
						</ComboboxCollection>
					</ComboboxGroup>
				)}
			</ComboboxList>
		</>
	);
}

function ViewRow({
	item,
	active,
	hasActions,
	onPick,
}: {
	item: ViewSwitcherItem;
	active: boolean;
	hasActions: boolean;
	onPick: (item: ViewSwitcherItem) => void;
}) {
	// The actions sit beside the option, not in it: the option cancels the
	// pointer down, so a menu trigger inside it would never open.
	return (
		<div className="group/view-row relative">
			<ComboboxListItem
				value={item}
				onClick={() => onPick(item)}
				data-slot="view-switcher-item"
				data-active={active || undefined}
				data-invalid={item.invalid ? true : undefined}
				// `disabled` gives `aria-disabled` and blocks the pick. The base
				// item style's `pointer-events-none` is re-enabled so the reason
				// infotip stays mouse-reachable.
				disabled={item.invalid}
				className={cn(
					hasActions && "pr-10",
					item.invalid && "data-disabled:pointer-events-auto",
				)}
			>
				<RowName item={item} />
				{active && <CheckIcon className="size-3.5 shrink-0 text-foreground" />}
			</ComboboxListItem>
			{hasActions && <RowActions id={item.id} />}
		</div>
	);
}

/**
 * Row label. An invalid row puts the "newer app version" infotip on the
 * name.
 *
 * The wrapper stops Enter from the trigger and from the portalled popup:
 * React bubbles both to the list, which clicks the highlighted row on
 * Enter. Other keys pass, so Escape still reaches the Base UI listeners.
 */
function RowName({ item }: { item: ViewSwitcherItem }) {
	if (!item.invalid)
		return <span className="min-w-0 flex-1 truncate">{item.name}</span>;
	return (
		// oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the handler only stops Enter from bubbling into the list's row click; the inner trigger is the interactive surface.
		<span
			className="contents"
			onKeyDown={(event) => {
				if (event.key === "Enter") event.stopPropagation();
			}}
		>
			<Infotip
				content={i18n._(INVALID_VIEW_REASON)}
				className="block min-w-0 flex-1 truncate text-left"
			>
				{item.name}
			</Infotip>
		</span>
	);
}

/**
 * Trailing hover actions. The wrapper stops the keys of the trigger:
 * React bubbles them to the list, which clicks the highlighted row on
 * Enter.
 */
function RowActions({ id }: { id: string }) {
	return (
		// oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the handler only stops keys from bubbling into the list's row click; the inner menu trigger is the interactive surface.
		<span
			data-slot="view-switcher-item-actions"
			onKeyDown={(event) => event.stopPropagation()}
			className={cn(
				"absolute inset-y-0 right-2 flex items-center",
				"opacity-0 transition-opacity duration-100",
				"group-hover/view-row:opacity-100 group-has-data-highlighted/view-row:opacity-100",
				"focus-within:opacity-100 has-aria-expanded:opacity-100",
			)}
		>
			<ItemMenuTrigger
				id={id}
				tooltip={t`View actions`}
				render={
					<Button
						type="button"
						variant="ghost"
						size="icon-xs"
						aria-label={t`View actions`}
						className="text-muted-foreground/70 hover:text-foreground aria-expanded:bg-muted/60 aria-expanded:text-foreground"
					/>
				}
			>
				<MoreIcon className="size-3.5" />
			</ItemMenuTrigger>
		</span>
	);
}

const SKELETON_WIDTHS = ["w-36", "w-24", "w-28"] as const;

function LoadingRows() {
	return (
		<div data-slot="view-switcher-loading" aria-hidden="true" className="p-1">
			{SKELETON_WIDTHS.map((width) => (
				<div key={width} className="flex h-8 items-center px-2">
					<Skeleton className={cn("h-4", width)} />
				</div>
			))}
		</div>
	);
}

function EmptyHint() {
	return (
		<div data-slot="view-switcher-empty" className="px-4 py-6 text-center">
			<Text as="p">{t`No saved views yet`}</Text>
			<Text as="p" size="caption" tone="muted" className="mt-1">
				{t`Filter the table, then save it as a view.`}
			</Text>
		</div>
	);
}

interface ViewSection {
	heading: string;
	items: ViewSwitcherItem[];
}

function sectionize(items: ReadonlyArray<ViewSwitcherItem>): ViewSection[] {
	return [...groupInOrder(items, (item) => item.section)].map(
		([heading, sectionItems]) => ({ heading, items: sectionItems }),
	);
}
