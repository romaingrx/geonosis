import { Autocomplete } from "@base-ui/react/autocomplete";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { t } from "@lingui/core/macro";
import { type ReactNode, useId, useMemo, useState } from "react";
import {
	ComboboxListEmpty,
	ComboboxListItem,
	ComboboxSearchInput,
	keepSearchOnItemPress,
} from "../../components/combobox";
import { IconButton } from "../../components/icon-button";
import { SegmentedControl } from "../../components/segmented-control";
import { Text } from "../../components/text";
import {
	CheckIcon,
	ChevronDownIcon,
	HideColumnIcon,
	PreferencesIcon,
	SortAscIcon,
	SortDescIcon,
} from "../../icons";
import { groupInOrder } from "../../lib/group-in-order";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";
import {
	Combobox,
	ComboboxCollection,
	ComboboxGroup,
	ComboboxLabel,
	ComboboxList,
} from "../../ui/combobox";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../../ui/select";
import { Separator } from "../../ui/separator";
import { labelTooltip, type TriggerTooltip } from "../core/trigger-tooltip";

interface OrderingOption {
	value: string;
	label: string;
	/** Optional category — drives the grouped headings in the picker. */
	group?: string;
}

export interface OrderingControl {
	options: ReadonlyArray<OrderingOption>;
	/**
	 * Currently selected field. `undefined` means "default ordering"
	 * (the caller strips sort from the URL in this state).
	 */
	value: string | undefined;
	/** `true` when the sort is descending. */
	desc: boolean;
	onChange: (value: string | undefined, desc: boolean) => void;
	/** Label shown next to the control. Defaults to "Sort by". */
	label?: string;
}

interface ColumnVisibilityOption {
	id: string;
	label: string;
	/** Optional category — drives the grouped headings in the picker. */
	group?: string;
	/**
	 * When `true`, the column is locked-on and never shows the toggle
	 * affordance. Use for anchor columns the table cannot live without
	 * (e.g. the row-key cell).
	 */
	required?: boolean;
}

export interface DisplayPropertiesControl {
	columns: ReadonlyArray<ColumnVisibilityOption>;
	/**
	 * `false` means hidden; anything else means visible. Matches
	 * TanStack Table's `VisibilityState` shape so it plugs in verbatim.
	 */
	visibility: Record<string, boolean>;
	onVisibilityChange: (next: Record<string, boolean>) => void;
	/** Label shown next to the control. Defaults to "Properties". */
	label?: string;
}

interface GroupingOption<TGroup extends string> {
	value: TGroup;
	label: string;
}

/** The field that splits the rows of a list into groups. One option can
 *  stand for no groups. */
export interface GroupingControl<TGroup extends string> {
	options: ReadonlyArray<GroupingOption<TGroup>>;
	value: TGroup;
	onChange: (value: TGroup) => void;
}

/** Shows the rows of a list as a table, or as the places of a map. */
export interface LayoutControl {
	value: "list" | "map";
	onChange: (value: "list" | "map") => void;
}

/** How many rows one page of the list shows. */
export interface PageSizeControl {
	options: ReadonlyArray<number>;
	value: number;
	onChange: (value: number) => void;
}

export interface ViewSettingsPopoverProps<TGroup extends string> {
	/** Controlled, so that a command can open the popover. */
	open: boolean;
	onOpenChange: (open: boolean) => void;
	layout?: LayoutControl;
	grouping?: GroupingControl<TGroup>;
	ordering?: OrderingControl;
	displayProperties?: DisplayPropertiesControl;
	pageSize?: PageSizeControl;
	/** Footer control that restores the default view. A slot, because
	 *  the app binds it to a command. */
	reset?: ReactNode;
	/** Optional extra controls rendered between built-ins and `reset`. */
	children?: ReactNode;
	/** Defaults to a tooltip that shows `triggerLabel`. */
	tooltip?: TriggerTooltip;
	triggerLabel?: string;
	className?: string;
}

/**
 * Popover housing secondary list controls — the grouping, sort field
 * selection, and column visibility. Trigger is an icon-only "sliders" button that
 * sits in the entity-list header next to {@link ViewFilterToggle}.
 *
 * The outer popover is intentionally compact — one row per control,
 * matching Linear's settings popover shape. The actual pickers open
 * as nested popovers so a 70-column metric registry doesn't overflow
 * the surface; users drill in only when changing something.
 */
export function ViewSettingsPopover<TGroup extends string>({
	open,
	onOpenChange,
	layout,
	grouping,
	ordering,
	displayProperties,
	pageSize,
	reset,
	children,
	tooltip,
	triggerLabel = t`View settings`,
	className,
}: ViewSettingsPopoverProps<TGroup>) {
	const wrapTrigger = tooltip ?? labelTooltip(triggerLabel);
	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			{wrapTrigger(
				<PopoverTrigger
					render={
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							aria-label={triggerLabel}
							className={cn("size-7", className)}
						/>
					}
				>
					<PreferencesIcon />
				</PopoverTrigger>,
			)}
			<PopoverContent align="end" className="w-72 p-0">
				<div className="flex flex-col py-1">
					{layout && <LayoutRow control={layout} />}
					{grouping && <GroupingRow control={grouping} />}
					{ordering && <OrderingRow control={ordering} />}
					{displayProperties && (
						<DisplayPropertiesRow control={displayProperties} />
					)}
					{pageSize && <PageSizeRow control={pageSize} />}
					{children}
				</div>
				{reset && (
					<>
						<Separator />
						<div className="flex justify-end px-2 py-1.5">{reset}</div>
					</>
				)}
			</PopoverContent>
		</Popover>
	);
}

const ROW_TRIGGER_CLASS = cn(
	textVariants({ size: "caption" }),
	"min-w-28 px-2",
);

/** One row of the popover: the visible label, then its control. */
function PopoverSettingRow({
	slot,
	label,
	labelId,
	children,
}: {
	slot: string;
	label: string;
	/** For a control that names itself with `aria-labelledby`. */
	labelId?: string;
	children: ReactNode;
}) {
	return (
		<div
			data-slot={slot}
			className="flex items-center justify-between gap-2 px-2.5 py-1"
		>
			<Text as="span" id={labelId} tone="muted">
				{label}
			</Text>
			{children}
		</div>
	);
}

function LayoutRow({ control }: { control: LayoutControl }) {
	return (
		<PopoverSettingRow slot="view-settings-layout" label={t`Layout`}>
			<SegmentedControl
				aria-label={t`Layout`}
				value={control.value}
				options={[
					{ value: "list", label: t`List` },
					{ value: "map", label: t`Map` },
				]}
				onChange={control.onChange}
			/>
		</PopoverSettingRow>
	);
}

function GroupingRow<TGroup extends string>({
	control,
}: {
	control: GroupingControl<TGroup>;
}) {
	const { options, value, onChange } = control;
	const labelId = useId();
	return (
		<PopoverSettingRow
			slot="view-settings-grouping"
			label={t`Group by`}
			labelId={labelId}
		>
			<Select
				value={value}
				items={options}
				onValueChange={(next) => {
					if (next !== null) onChange(next);
				}}
			>
				<SelectTrigger
					aria-labelledby={labelId}
					size="sm"
					className={ROW_TRIGGER_CLASS}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent align="end" alignItemWithTrigger={false}>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</PopoverSettingRow>
	);
}

function PageSizeRow({ control }: { control: PageSizeControl }) {
	const { options, value, onChange } = control;
	const labelId = useId();
	const items = options.map((size) => ({ value: size, label: String(size) }));
	return (
		<PopoverSettingRow
			slot="view-settings-page-size"
			label={t`Rows per page`}
			labelId={labelId}
		>
			<Select
				value={value}
				items={items}
				onValueChange={(next) => {
					if (next !== null) onChange(next);
				}}
			>
				<SelectTrigger
					aria-labelledby={labelId}
					size="sm"
					className={ROW_TRIGGER_CLASS}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent align="end" alignItemWithTrigger={false}>
					{items.map((item) => (
						<SelectItem key={item.value} value={item.value}>
							{item.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</PopoverSettingRow>
	);
}

function OrderingRow({ control }: { control: OrderingControl }) {
	const { options, value, desc, onChange, label = t`Sort by` } = control;
	const selected = options.find((option) => option.value === value);
	return (
		<PopoverSettingRow slot="view-settings-ordering" label={label}>
			<div className="flex items-center gap-1">
				<IconButton
					label={desc ? t`Switch to ascending` : t`Switch to descending`}
					tooltip={desc ? t`Descending` : t`Ascending`}
					size="icon-xs"
					aria-pressed={desc}
					onClick={() => onChange(value, !desc)}
					disabled={value === undefined}
					className="text-muted-foreground hover:text-foreground"
				>
					{desc ? <SortDescIcon /> : <SortAscIcon />}
				</IconButton>
				<OrderingFieldPicker
					options={options}
					value={value}
					selectedLabel={selected?.label}
					onChange={(field) => onChange(field, desc)}
				/>
			</div>
		</PopoverSettingRow>
	);
}

interface OrderingFieldPickerProps {
	options: ReadonlyArray<OrderingOption>;
	value: string | undefined;
	selectedLabel: string | undefined;
	onChange: (value: string | undefined) => void;
}

function OrderingFieldPicker({
	options,
	value,
	selectedLabel,
	onChange,
}: OrderingFieldPickerProps) {
	const [open, setOpen] = useState(false);
	const { contains } = Autocomplete.useFilter();
	const sections = useMemo(() => {
		const fields = groupOptions(options).map((group): OptionGroup<SortRow> => ({
			key: group.key,
			heading: group.heading,
			items: group.items.map((option) => ({ kind: "field", option })),
		}));
		if (value === undefined) return fields;
		const clear: OptionGroup<SortRow> = {
			key: CLEAR_SORT_KEY,
			heading: undefined,
			items: [{ kind: "clear" }],
		};
		return [clear, ...fields];
	}, [options, value]);

	function pick(row: SortRow) {
		onChange(row.kind === "clear" ? undefined : row.option.value);
		setOpen(false);
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button
						type="button"
						variant="outline"
						size="sm"
						aria-haspopup="listbox"
						aria-expanded={open}
						className={cn(ROW_TRIGGER_CLASS, "justify-between gap-1")}
					/>
				}
			>
				<span className="truncate">{selectedLabel ?? t`Default`}</span>
				<ChevronDownIcon className="text-muted-foreground" />
			</PopoverTrigger>
			<PopoverContent align="end" className="w-64 overflow-hidden p-0">
				<Autocomplete.Root
					inline
					open
					autoHighlight
					items={sections}
					itemToStringValue={(row: SortRow) =>
						row.kind === "clear" ? "" : row.option.label
					}
					// A search hides the clear row: it matches no field.
					filter={(row: SortRow, query: string) =>
						row.kind === "field" &&
						(contains(row.option.label, query) ||
							(row.option.group !== undefined &&
								contains(row.option.group, query)))
					}
				>
					<ComboboxSearchInput
						placeholder={t`Search field…`}
						aria-label={t`Search sort fields`}
					/>
					<ComboboxListEmpty>{t`No matching field.`}</ComboboxListEmpty>
					<ComboboxList className="max-h-72 overflow-x-hidden p-0">
						{(section: OptionGroup<SortRow>) => (
							<ComboboxGroup
								key={section.key}
								items={section.items}
								className="overflow-hidden p-1 not-first:border-t"
							>
								{section.heading !== undefined && (
									<ComboboxLabel
										className={textVariants({
											size: "inherit",
											weight: "medium",
										})}
									>
										{section.heading}
									</ComboboxLabel>
								)}
								<ComboboxCollection>
									{(row: SortRow) =>
										row.kind === "clear" ? (
											<ComboboxListItem
												key={CLEAR_SORT_KEY}
												value={row}
												onClick={() => pick(row)}
												className={textVariants({
													size: "caption",
													tone: "muted",
												})}
											>
												<HideColumnIcon className="size-3.5" />
												{t`Clear sort`}
											</ComboboxListItem>
										) : (
											<ComboboxListItem
												key={row.option.value}
												value={row}
												onClick={() => pick(row)}
												className="justify-between"
											>
												<span className="truncate">{row.option.label}</span>
												{row.option.value === value && (
													<CheckIcon className="size-3.5 text-foreground" />
												)}
											</ComboboxListItem>
										)
									}
								</ComboboxCollection>
							</ComboboxGroup>
						)}
					</ComboboxList>
				</Autocomplete.Root>
			</PopoverContent>
		</Popover>
	);
}

const CLEAR_SORT_KEY = "__clear__";

type SortRow = { kind: "clear" } | { kind: "field"; option: OrderingOption };

function DisplayPropertiesRow({
	control,
}: {
	control: DisplayPropertiesControl;
}) {
	const { columns, label = t`Properties` } = control;
	const visibleCount = columns.reduce((acc, column) => {
		const isVisible = control.visibility[column.id] !== false;
		return acc + (isVisible ? 1 : 0);
	}, 0);
	return (
		<PopoverSettingRow slot="view-settings-display-properties" label={label}>
			<DisplayPropertiesPicker
				control={control}
				summary={`${visibleCount}/${columns.length}`}
			/>
		</PopoverSettingRow>
	);
}

interface DisplayPropertiesPickerProps {
	control: DisplayPropertiesControl;
	summary: string;
}

function DisplayPropertiesPicker({
	control,
	summary,
}: DisplayPropertiesPickerProps) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button
						type="button"
						variant="outline"
						size="sm"
						aria-haspopup="listbox"
						aria-expanded={open}
						className={cn(
							ROW_TRIGGER_CLASS,
							"justify-between gap-1 tabular-nums",
						)}
					/>
				}
			>
				<span className="truncate">{summary}</span>
				<ChevronDownIcon className="text-muted-foreground" />
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 overflow-hidden p-0">
				<DisplayPropertiesList control={control} />
			</PopoverContent>
		</Popover>
	);
}

interface ColumnGroup extends OptionGroup<ColumnVisibilityOption> {
	/** The ids of the group's columns that are not required. */
	togglable: string[];
}

/**
 * The column toggles, as the options of a multiple combobox: a visible
 * column is a selected value. A pick keeps the search, and the popover
 * stays open.
 */
function DisplayPropertiesList({
	control,
}: {
	control: DisplayPropertiesControl;
}) {
	const { columns, visibility, onVisibilityChange } = control;
	const [search, setSearch] = useState("");
	const { contains } = ComboboxPrimitive.useFilter();
	const sections = useMemo(
		() =>
			groupOptions(columns).map((group): ColumnGroup => ({
				key: group.key,
				heading: group.heading,
				items: group.items,
				togglable: group.items
					.filter((column) => column.required !== true)
					.map((column) => column.id),
			})),
		[columns],
	);
	const isVisible = (id: string) => visibility[id] !== false;

	const setVisible = (ids: ReadonlyArray<string>, next: boolean) => {
		const patch: Record<string, boolean> = { ...visibility };
		for (const id of ids) patch[id] = next;
		onVisibilityChange(patch);
	};

	const allTogglableIds = sections.flatMap((section) => section.togglable);
	const allShown =
		allTogglableIds.length > 0 && allTogglableIds.every((id) => isVisible(id));
	const allHidden = allTogglableIds.every((id) => !isVisible(id));

	return (
		<>
			<Combobox
				inline
				open
				autoHighlight
				multiple
				items={sections}
				value={columns.filter((column) => isVisible(column.id))}
				isItemEqualToValue={(a, b) => a.id === b.id}
				itemToStringValue={(column: ColumnVisibilityOption) => column.label}
				filter={(column: ColumnVisibilityOption, query: string) =>
					contains(column.label, query) ||
					(column.group !== undefined && contains(column.group, query))
				}
				inputValue={search}
				onInputValueChange={keepSearchOnItemPress(setSearch)}
				onValueChange={(next) => {
					const shown = new Set(next.map((column) => column.id));
					const patch: Record<string, boolean> = { ...visibility };
					for (const id of allTogglableIds) {
						if (shown.has(id) !== isVisible(id)) patch[id] = shown.has(id);
					}
					onVisibilityChange(patch);
				}}
			>
				<ComboboxSearchInput
					placeholder={t`Search columns…`}
					aria-label={t`Search columns`}
				/>
				<ComboboxListEmpty>{t`No matching column.`}</ComboboxListEmpty>
				<ComboboxList className="max-h-96 overflow-x-hidden p-0">
					{(section: ColumnGroup) => (
						<ComboboxGroup
							key={section.key}
							items={section.items}
							className="overflow-hidden p-1 not-first:border-t"
						>
							{section.heading !== undefined && (
								<GroupHeading
									label={section.heading}
									visible={section.togglable.filter(isVisible).length}
									total={section.togglable.length}
									onShowAll={() => setVisible(section.togglable, true)}
									onHideAll={() => setVisible(section.togglable, false)}
								/>
							)}
							<ComboboxCollection>
								{(column: ColumnVisibilityOption) => (
									<ColumnRow
										key={column.id}
										column={column}
										visible={isVisible(column.id)}
									/>
								)}
							</ComboboxCollection>
						</ComboboxGroup>
					)}
				</ComboboxList>
			</Combobox>
			<div className="flex items-center justify-between border-t border-border/50 px-2 py-1.5">
				<Button
					type="button"
					variant="ghost"
					size="xs"
					disabled={allShown || allTogglableIds.length === 0}
					onClick={() => setVisible(allTogglableIds, true)}
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"px-2 hover:text-foreground",
					)}
				>
					{t`Show all`}
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="xs"
					disabled={allHidden || allTogglableIds.length === 0}
					onClick={() => setVisible(allTogglableIds, false)}
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"px-2 hover:text-foreground",
					)}
				>
					{t`Hide all`}
				</Button>
			</div>
		</>
	);
}

function ColumnRow({
	column,
	visible,
}: {
	column: ColumnVisibilityOption;
	visible: boolean;
}) {
	const required = column.required === true;
	return (
		<ComboboxListItem
			value={column}
			disabled={required}
			className={cn(visible && "data-highlighted:bg-accent/60")}
		>
			{/* The option carries `aria-selected`, so the box only draws the state. */}
			<span
				aria-hidden
				className={cn(
					"flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border transition-colors",
					visible
						? "border-foreground bg-foreground text-background"
						: "border-muted-foreground/30 bg-transparent",
				)}
			>
				{visible && <CheckIcon className="size-2.5" />}
			</span>
			<Text as="span" className="min-w-0 flex-1 truncate">
				{column.label}
			</Text>
			{required && (
				<Text as="span" size="caption" className="text-muted-foreground/50">
					{t`Locked`}
				</Text>
			)}
		</ComboboxListItem>
	);
}

interface GroupHeadingProps {
	label: string;
	visible: number;
	total: number;
	onShowAll: () => void;
	onHideAll: () => void;
}

/**
 * Section heading row — small-caps label + visible-count chip.
 *
 * Bi-state chip with mixed-state lean: clicking when *anything* is
 * visible (mixed or fully-shown) hides the whole section; clicking
 * when nothing is visible shows the whole section. This matches the
 * "user wants to fine-tune from a clean slate" intuition — start by
 * toggling the section off, then opt back into the columns you care
 * about. The global "Show all / Hide all" buttons in the footer
 * cover the bulk-flip case.
 */
function GroupHeading({
	label,
	visible,
	total,
	onShowAll,
	onHideAll,
}: GroupHeadingProps) {
	const anyVisible = visible > 0;
	const action = anyVisible ? onHideAll : onShowAll;
	const tooltip = anyVisible
		? t`Hide all in ${label}`
		: t`Show all in ${label}`;
	return (
		<div
			className={cn(
				textVariants({ size: "caption" }),
				"flex items-center justify-between gap-2 px-2 py-1.5",
			)}
		>
			<ComboboxLabel
				className={cn(
					textVariants({ size: "caption", weight: "medium" }),
					"truncate p-0 text-muted-foreground/50",
				)}
			>
				{label}
			</ComboboxLabel>
			{total > 0 && (
				<button
					type="button"
					onClick={(e) => {
						e.preventDefault();
						action();
					}}
					// The list clicks its highlighted row on Enter. The chip keeps
					// its own Enter.
					onKeyDown={(e) => {
						if (e.key === "Enter") e.stopPropagation();
					}}
					className={cn(
						textVariants({ size: "caption" }),
						"rounded px-1.5 py-0.5 text-muted-foreground/50 tabular-nums transition-colors hover:bg-muted/30 hover:text-foreground",
					)}
					title={tooltip}
				>
					{visible}/{total}
				</button>
			)}
		</div>
	);
}

interface OptionGroup<T> {
	key: string;
	heading: string | undefined;
	items: T[];
}

const UNGROUPED_KEY = "__ungrouped__";

function groupOptions<T extends { group?: string }>(
	options: ReadonlyArray<T>,
): OptionGroup<T>[] {
	return [...groupInOrder(options, (option) => option.group)].map(
		([heading, items]) => ({ key: heading ?? UNGROUPED_KEY, heading, items }),
	);
}
