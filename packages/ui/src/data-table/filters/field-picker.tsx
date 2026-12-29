import { Autocomplete } from "@base-ui/react/autocomplete";
import { t } from "@lingui/core/macro";
import { Fragment, type Ref } from "react";
import {
	ComboboxListEmpty,
	ComboboxListItem,
	ComboboxSearchInput,
} from "../../components/combobox";
import {
	type PopoverSheetHandle,
	PopoverSheetTrigger,
} from "../../components/popover-sheet";
import { ChevronRightIcon } from "../../icons/core";
import { textVariants } from "../../lib/typography";
import {
	ComboboxCollection,
	ComboboxGroup,
	ComboboxLabel,
	ComboboxList,
	ComboboxSeparator,
} from "../../ui/combobox";
import { ValueLabel } from "../../value/value-label";
import type {
	ClearAllItem,
	FilterState,
	RenderClearAll,
	UiFilterField,
} from "./types";

/** Opens the value panel of the field whose key is the payload. */
export type FieldPanelHandle = PopoverSheetHandle<string>;

/** The pause before a hovered row opens its value panel. */
const HOVER_DELAY_MS = 75;

const CLEAR_ALL: ClearAllItem = { clearAll: true };

type PickerItem = UiFilterField | ClearAllItem;

function isClearAll(item: PickerItem): item is ClearAllItem {
	return "clearAll" in item;
}

/**
 * What a row does: open the value panel of its field, on hover or on a
 * press, or report the press.
 */
type RowAction =
	| { panel: FieldPanelHandle; onPick?: never }
	| { onPick: (field: UiFilterField) => void; panel?: never };

/** The searchable field list of a filter popover. */
export function FieldPicker({
	fields,
	state,
	searchRef,
	clearAll,
	...action
}: {
	fields: ReadonlyArray<UiFilterField>;
	state: ReadonlyArray<FilterState>;
	searchRef?: Ref<HTMLInputElement>;
	/** The last row of the list, below a separator, while the search is empty. */
	clearAll?: RenderClearAll;
} & RowAction) {
	const { contains } = Autocomplete.useFilter();
	const clusters: PickerCluster[] = clusterByGroup(fields);
	if (clearAll) {
		clusters.push({ key: "clear-all", heading: null, items: [CLEAR_ALL] });
	}
	return (
		<Autocomplete.Root
			inline
			open
			autoHighlight
			items={clusters}
			itemToStringValue={(item: PickerItem) =>
				isClearAll(item) ? "" : item.label
			}
			filter={(item: PickerItem, query: string) =>
				isClearAll(item)
					? query === ""
					: searchTerms(item).some((term) => contains(term, query))
			}
		>
			<ComboboxSearchInput
				ref={searchRef}
				aria-label={t`Filter`}
				placeholder={t`Filter…`}
			/>
			<ComboboxListEmpty>{t`No filters match.`}</ComboboxListEmpty>
			<FieldList state={state} action={action} clearAll={clearAll} />
		</Autocomplete.Root>
	);
}

function FieldList({
	state,
	action,
	clearAll,
}: {
	state: ReadonlyArray<FilterState>;
	action: RowAction;
	clearAll: RenderClearAll | undefined;
}) {
	const clusters = Autocomplete.useFilteredItems<PickerCluster>();
	return (
		<ComboboxList className="max-h-[300px] overflow-x-hidden p-0 max-md:max-h-none">
			{clusters.map((cluster) => (
				<ComboboxGroup
					key={cluster.key}
					items={cluster.items}
					className={
						cluster.heading === null ? undefined : "overflow-hidden p-1"
					}
				>
					{cluster.heading !== null && (
						<ComboboxLabel
							className={textVariants({ size: "inherit", weight: "medium" })}
						>
							{cluster.heading}
						</ComboboxLabel>
					)}
					<ComboboxCollection>
						{(item: PickerItem) =>
							isClearAll(item) ? (
								clearAll && (
									<Fragment key="clear-all">
										<ComboboxSeparator className="my-0" />
										{clearAll(item)}
									</Fragment>
								)
							) : (
								<FieldRow
									key={item.key}
									field={item}
									isActive={state.some((s) => s.key === item.key)}
									action={action}
								/>
							)
						}
					</ComboboxCollection>
				</ComboboxGroup>
			))}
		</ComboboxList>
	);
}

/** A field is findable by its label, its group heading, and its keywords. */
function searchTerms(field: UiFilterField): ReadonlyArray<string> {
	return [field.label, field.group, ...(field.keywords ?? [])].filter(
		(term): term is string => Boolean(term),
	);
}

interface PickerCluster {
	key: string;
	heading: string | null;
	items: PickerItem[];
}

/**
 * Cluster fields by their optional `group` heading while preserving the
 * authored field order across cluster boundaries — ungrouped fields
 * appear in their original positions; grouped fields collapse into one
 * cluster the first time their heading is seen. The heading order
 * therefore matches the first-occurrence order in the input array.
 */
function clusterByGroup(fields: ReadonlyArray<UiFilterField>): PickerCluster[] {
	const clusters: PickerCluster[] = [];
	const groupIndex = new Map<string, number>();
	for (const field of fields) {
		const heading = field.group ?? null;
		if (heading === null) {
			const last = clusters.at(-1);
			if (last?.heading === null) {
				last.items.push(field);
			} else {
				clusters.push({
					key: `flat-${clusters.length}`,
					heading: null,
					items: [field],
				});
			}
			continue;
		}
		const existing = groupIndex.get(heading);
		if (existing !== undefined) {
			clusters[existing]?.items.push(field);
			continue;
		}
		groupIndex.set(heading, clusters.length);
		clusters.push({ key: heading, heading, items: [field] });
	}
	return clusters;
}

function FieldRow({
	field,
	isActive,
	action,
}: {
	field: UiFilterField;
	isActive: boolean;
	action: RowAction;
}) {
	const { panel, onPick } = action;
	const row = (
		<ComboboxListItem
			value={field}
			onClick={onPick && (() => onPick(field))}
			className="gap-2 group-data-popup-open/field:bg-accent"
		>
			<ValueLabel
				icon={field.icon}
				iconSize="size-4"
				iconClassName={isActive ? "text-foreground" : "text-muted-foreground"}
				className="flex-1"
			>
				{field.label}
			</ValueLabel>
			{isActive && (
				<span
					aria-hidden="true"
					className="size-1.5 rounded-full bg-foreground"
				/>
			)}
			<ChevronRightIcon className="size-3.5 text-muted-foreground" />
		</ComboboxListItem>
	);
	if (!panel) return row;
	// The trigger wraps the option: the option id follows its index in the
	// filtered list, and a trigger whose id changes stops opening on hover.
	return (
		<PopoverSheetTrigger<string>
			handle={panel}
			payload={field.key}
			openOnHover
			delay={HOVER_DELAY_MS}
			nativeButton={false}
			render={<div />}
			className="group/field"
			role="presentation"
			tabIndex={-1}
			aria-haspopup={undefined}
			aria-expanded={undefined}
			aria-controls={undefined}
		>
			{row}
		</PopoverSheetTrigger>
	);
}
