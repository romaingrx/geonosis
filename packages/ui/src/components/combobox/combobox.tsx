"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { t } from "@lingui/core/macro";
import {
	type FocusEventHandler,
	Fragment,
	type ReactElement,
	type ReactNode,
	type Ref,
	useId,
	useState,
} from "react";
import { useIsMobile } from "../../hooks/use-mobile";
import { CheckIcon, ChevronUpDownIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	Combobox as ComboboxRoot,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxList,
	ComboboxSeparator,
} from "../../ui/combobox";
import {
	Drawer,
	DrawerBody,
	DrawerTrigger,
	DrawerVirtualKeyboardProvider,
} from "../../ui/drawer";
import { Spinner } from "../../ui/spinner";
import { BottomSheetContent } from "../bottom-sheet";
import { Text } from "../text";
import { ComboboxItemText } from "./item-text";
import { ComboboxListItem } from "./list-item";
import { ComboboxSearchInput } from "./search-input";
import { useSearchQuery } from "./search-query";

/** What a trigger shows: the selected item, or the placeholder. */
export interface ComboboxSelection {
	label: string;
	description: string | null;
}

/**
 * The accessible name of the trigger and of the search input. A form
 * field passes the id of its label.
 */
export type ComboboxName =
	| { "aria-label": string; "aria-labelledby"?: never }
	| { "aria-labelledby": string; "aria-label"?: never };

/**
 * A select with a search input in its popup, on Base UI Combobox. The
 * caller owns the value and the items. Picking the selected item again
 * keeps it.
 */
export type ComboboxProps<T> = ComboboxBaseProps<T> & ComboboxName;

export interface ComboboxBaseProps<T> {
	value: T | null;
	onValueChange: (next: T) => void;
	items: readonly T[];
	getKey: (item: T) => string;
	getLabel: (item: T) => string;
	/** A second line under the label, in the trigger and in each row. */
	getDescription?: (item: T) => string | null;
	/** Replaces the label and the second line of each row. The trigger
	 *  still shows `getLabel` and `getDescription`. */
	renderItem?: (item: T) => ReactNode;
	/** Replaces the default trigger. The combobox adds the trigger behavior. */
	renderTrigger?: (selection: ComboboxSelection) => ReactElement;
	/** Draws a separator after the matching rows. */
	separatorAfter?: (item: T) => boolean;
	/**
	 * Receives the search after a short pause. The caller then filters
	 * `items`. Without it, the combobox matches the label and the
	 * description.
	 */
	onQueryChange?: (query: string) => void;
	/** True until `items` match the last reported search. */
	loading?: boolean;
	placeholder?: string;
	emptyState?: ReactNode;
	/** Shows under the results, such as the attribution of a data source. */
	footer?: ReactNode;
	disabled?: boolean;
	className?: string;
	contentClassName?: string;
	contentAlign?: "start" | "center" | "end";
	/** Lands on the trigger, which is the form control. */
	id?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: boolean;
	ref?: Ref<HTMLButtonElement>;
	onBlur?: FocusEventHandler<HTMLButtonElement>;
}

/** Keys that pick or move the highlight, blocked while a search waits. */
const WAITING_SEARCH_KEYS = new Set([
	"Enter",
	"ArrowUp",
	"ArrowDown",
	"Home",
	"End",
	"PageUp",
	"PageDown",
]);

export function Combobox<T>({
	value,
	onValueChange,
	items,
	getKey,
	getLabel,
	getDescription,
	renderItem,
	renderTrigger,
	separatorAfter,
	onQueryChange,
	loading = false,
	placeholder = t`Search…`,
	emptyState = t`No results.`,
	footer,
	disabled,
	className,
	contentClassName,
	contentAlign = "start",
	"aria-label": ariaLabel,
	id,
	"aria-labelledby": ariaLabelledBy,
	"aria-describedby": ariaDescribedBy,
	"aria-invalid": ariaInvalid,
	ref,
	onBlur,
}: ComboboxProps<T>) {
	const { contains } = ComboboxPrimitive.useFilter();
	const search = useComboboxSearch({ items, loading, onQueryChange });
	const isMobile = useIsMobile();
	const [sheetOpen, setSheetOpen] = useState(false);
	const sheetId = useId();
	const selection: ComboboxSelection =
		value === null
			? { label: placeholder, description: null }
			: {
					label: getLabel(value),
					description: getDescription?.(value) ?? null,
				};
	const name = { "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy };
	const triggerProps = {
		id,
		...name,
		"aria-describedby": ariaDescribedBy,
		"aria-invalid": ariaInvalid,
		onBlur,
		disabled,
		render: (renderTrigger ?? defaultTrigger(value === null, className))(
			selection,
		),
	};

	const root = (children: ReactNode) => (
		<ComboboxRoot<T>
			items={search.items}
			value={value}
			onValueChange={(next) => {
				if (next !== null) onValueChange(next);
			}}
			itemToStringLabel={getLabel}
			isItemEqualToValue={(item, selected) => getKey(item) === getKey(selected)}
			filter={
				onQueryChange
					? null
					: (item: T, query: string) =>
							contains(getLabel(item), query) ||
							contains(getDescription?.(item) ?? "", query)
			}
			onInputValueChange={(next, details) => {
				// Base UI clears the search when the popup closes. Report it at
				// once, so a quick reopen does not show the old results.
				if (details.reason === "input-clear") search.query.flush(next);
				else search.query.set(next);
			}}
			autoHighlight
			disabled={disabled}
			// The phone sheet holds an inline list, which follows the sheet.
			{...(isMobile && {
				inline: true,
				open: sheetOpen,
				onOpenChange: setSheetOpen,
			})}
		>
			{children}
		</ComboboxRoot>
	);
	const searchInput = (
		<ComboboxSearchInput
			placeholder={placeholder}
			{...name}
			onKeyDown={(event) => {
				if (search.searching && WAITING_SEARCH_KEYS.has(event.key))
					event.preventBaseUIHandler();
			}}
		/>
	);
	const results = (
		<>
			<ComboboxPrimitive.Status className="empty:hidden">
				{search.searching && (
					<div
						className={cn(
							textVariants({ tone: "muted" }),
							"flex items-center justify-center gap-2 py-6",
						)}
					>
						<Spinner aria-hidden="true" />
						{t`Searching…`}
					</div>
				)}
			</ComboboxPrimitive.Status>
			<ComboboxEmpty
				// An inline list has no popup to mark it empty.
				className={cn(
					"py-6 text-popover-foreground empty:p-0",
					isMobile && "flex",
				)}
			>
				{search.searching ? null : emptyState}
			</ComboboxEmpty>
			<ComboboxList
				className={cn(
					"overflow-x-hidden",
					isMobile ? "max-h-none overflow-y-visible" : "max-h-[300px]",
				)}
				hidden={search.searching}
			>
				{(item: T) => (
					<Fragment key={getKey(item)}>
						<ComboboxListItem value={item} className="items-start max-md:py-3">
							<CheckIcon className="mt-0.5 size-4 shrink-0 opacity-0 group-data-selected/item:opacity-100" />
							<div className="flex min-w-0 flex-1 flex-col">
								{renderItem ? (
									renderItem(item)
								) : (
									<ComboboxItemText
										label={getLabel(item)}
										description={getDescription?.(item) ?? null}
									/>
								)}
							</div>
						</ComboboxListItem>
						{separatorAfter?.(item) && (
							<ComboboxSeparator className="last:hidden" />
						)}
					</Fragment>
				)}
			</ComboboxList>
			{footer}
		</>
	);

	if (isMobile) {
		return (
			<Drawer open={sheetOpen} onOpenChange={setSheetOpen}>
				<DrawerVirtualKeyboardProvider>
					<DrawerTrigger
						ref={ref}
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the same select-only combobox as the trigger of the popup: it opens a sheet with a search, which a <select> cannot hold.
						role="combobox"
						aria-expanded={sheetOpen}
						aria-controls={sheetId}
						{...triggerProps}
					/>
					<BottomSheetContent id={sheetId} {...name} className="h-[85dvh]">
						{root(
							<>
								<div className="px-2 pb-1">{searchInput}</div>
								<DrawerBody className="px-2">{results}</DrawerBody>
							</>,
						)}
					</BottomSheetContent>
				</DrawerVirtualKeyboardProvider>
			</Drawer>
		);
	}
	return root(
		<>
			<ComboboxPrimitive.Trigger
				ref={ref}
				{...triggerProps}
				onKeyDown={(event) => {
					// A pick saves at once, so a stray key on the closed trigger must not pick an item.
					if (event.key.length === 1) event.preventBaseUIHandler();
				}}
			/>
			<ComboboxContent
				align={contentAlign}
				sideOffset={4}
				className={cn("min-w-0 border ring-0", contentClassName)}
			>
				{searchInput}
				{results}
			</ComboboxContent>
		</>,
	);
}

/**
 * The search state. While a search waits, the rows belong to an older
 * search: the popup hides them and blocks the keys that pick or move the
 * highlight. The list keeps the rows of the render where the search
 * started, also when the caller clears `items` during its fetch, so the
 * highlight lands on the first new row.
 */
function useComboboxSearch<T>({
	items,
	loading,
	onQueryChange,
}: {
	items: readonly T[];
	loading: boolean;
	onQueryChange: ((query: string) => void) | undefined;
}) {
	const { query, waiting } = useSearchQuery(onQueryChange);
	const searching = loading || waiting;
	// A caller may pass new rows on each render, so only a change of
	// `searching` sets the frozen rows.
	const [frozen, setFrozen] = useState<readonly T[] | null>(null);
	if (searching && frozen === null) setFrozen(items);
	if (!searching && frozen !== null) setFrozen(null);
	return { query, searching, items: searching ? (frozen ?? items) : items };
}

function defaultTrigger(isPlaceholder: boolean, className: string | undefined) {
	return (selection: ComboboxSelection) => (
		<Button
			type="button"
			variant="outline"
			className={cn(
				"h-auto w-full justify-between py-2",
				textVariants({ size: "inherit", weight: "normal" }),
				isPlaceholder && "text-muted-foreground",
				className,
			)}
		>
			<span className="flex min-w-0 flex-1 flex-col items-start text-left">
				<span className="w-full truncate">{selection.label}</span>
				{selection.description && (
					<Text
						as="span"
						size="caption"
						tone="muted"
						className="w-full truncate"
					>
						{selection.description}
					</Text>
				)}
			</span>
			<ChevronUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
		</Button>
	);
}
