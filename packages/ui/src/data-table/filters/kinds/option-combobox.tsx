import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { t } from "@lingui/core/macro";
import { type ReactNode, useMemo, useState } from "react";
import {
	ComboboxListEmpty,
	ComboboxListItem,
	ComboboxSearchInput,
	keepSearchOnItemPress,
} from "../../../components/combobox";
import { DEFAULT_SEARCH_DEBOUNCE_MS } from "../../../constants";
import { useDebouncedMirror } from "../../../hooks/use-debounced-mirror";
import { Button } from "../../../ui/button";
import { Checkbox } from "../../../ui/checkbox";
import { ComboboxList } from "../../../ui/combobox";
import { usePanelDraft } from "../panel-draft";
import { OptionRow } from "./option-row";
import type {
	OptionRowRenderer,
	UiFilterFieldBase,
	UiFilterOption,
} from "./types";
import { useFieldAutoFocus } from "./use-field-auto-focus";

/**
 * The option `*FieldExt` props of `multiOption`.
 *
 * - `options` / `counts` — picker rows + per-row counts.
 * - `searchValue` / `onSearchChange` / `isLoading` — server-driven
 *   options. When `onSearchChange` is set, the panel does not filter
 *   the options and pipes the input through `useDebouncedMirror` to
 *   the upstream callback.
 * - `renderOption` — render-slot escape hatch for non-trivial rows
 *   (avatars, badges, color swatches).
 */
export interface OptionSourceExt {
	options?: ReadonlyArray<UiFilterOption>;
	counts?: Record<string, number>;
	searchValue?: string;
	onSearchChange?: (search: string) => void;
	isLoading?: boolean;
	renderOption?: OptionRowRenderer;
}

const NOOP_SEARCH: (search: string) => void = () => {};
const NO_OPTIONS: ReadonlyArray<UiFilterOption> = [];

/**
 * Root props for an option panel. The list renders inline in the filter
 * popover, and each item is identified by its option value, not its label.
 */
export function useOptionComboboxProps(field: OptionSourceExt) {
	const options = field.options ?? NO_OPTIONS;
	const items = useMemo(
		() =>
			ComboboxPrimitive.createItems(options, {
				getValue: (option) => option.value,
				getLabel: (option) => option.label,
			}),
		[options],
	);
	const search = useDebouncedMirror({
		source: field.searchValue ?? "",
		onChange: field.onSearchChange ?? NOOP_SEARCH,
		delay: DEFAULT_SEARCH_DEBOUNCE_MS,
	});
	const [searchAtOpen] = useState(search.value);
	// A search is no value, so there is nothing to apply.
	usePanelDraft({
		isEdited: () => search.value !== searchAtOpen,
		commit: () => {},
	});
	return {
		inline: true,
		// With `inline` alone, Base UI keeps `open` false: Enter then picks
		// nothing, and Escape clears the selection.
		open: true,
		autoHighlight: true,
		items,
		// The server already filtered the options of an async field.
		filter: field.onSearchChange ? null : undefined,
		inputValue: search.value,
		onInputValueChange: keepSearchOnItemPress(search.set),
	} as const;
}

/** Search input, empty state, and rows of an option panel. Render it inside
 *  a `Combobox` that spreads `useOptionComboboxProps`. */
export function OptionComboboxBody({
	field,
	isSelected,
	onBack,
}: {
	field: Pick<UiFilterFieldBase, "label"> & OptionSourceExt;
	isSelected: (value: string) => boolean;
	onBack: () => void;
}) {
	return (
		<>
			<OptionSearchInput label={field.label} onBack={onBack} />
			<OptionEmpty loading={field.isLoading} />
			<ComboboxList className="max-h-[300px] overflow-x-hidden p-0 max-md:max-h-none">
				{(option: UiFilterOption) => {
					const selected = isSelected(option.value);
					const count = field.counts?.[option.value];
					return (
						<ComboboxListItem key={option.value} value={option.value}>
							{/* The item carries `aria-selected`, so the checkbox only
							    draws the state. */}
							<Checkbox
								checked={selected}
								tabIndex={-1}
								aria-hidden="true"
								className="pointer-events-none"
							/>
							<OptionRow
								option={option}
								isSelected={selected}
								count={count}
								renderOption={field.renderOption}
							/>
						</ComboboxListItem>
					);
				}}
			</ComboboxList>
		</>
	);
}

/** The search input of an option panel. ArrowLeft at the start goes back. */
export function OptionSearchInput({
	label,
	onBack,
}: {
	label: string;
	onBack: () => void;
}) {
	const autoFocus = useFieldAutoFocus();
	return (
		<ComboboxSearchInput
			// eslint-disable-next-line jsx-a11y/no-autofocus -- transient surface: the popover picks this field as its initial focus
			autoFocus={autoFocus}
			aria-label={label}
			placeholder={t`Filter ${label.toLowerCase()}…`}
			onKeyDown={(event) => {
				const input = event.currentTarget;
				if (
					event.key === "ArrowLeft" &&
					input.selectionStart === 0 &&
					input.selectionEnd === 0
				) {
					event.preventDefault();
					onBack();
				}
			}}
		/>
	);
}

/** The "no match" row of an option panel, or its loading text. */
export function OptionEmpty({ loading = false }: { loading?: boolean }) {
	return (
		<ComboboxListEmpty>
			{loading ? t`Loading…` : t`No options match.`}
		</ComboboxListEmpty>
	);
}

export function OptionClearButton({
	onClear,
	children,
}: {
	onClear: () => void;
	children: ReactNode;
}) {
	return (
		<div className="border-t p-2">
			<Button
				type="button"
				variant="ghost"
				size="xs"
				onClick={onClear}
				className="w-full text-muted-foreground"
			>
				{children}
			</Button>
		</div>
	);
}
