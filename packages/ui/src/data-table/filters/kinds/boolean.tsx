import { msg, t } from "@lingui/core/macro";
import { useMemo } from "react";
import { ComboboxListItem } from "../../../components/combobox";
import { Combobox, ComboboxList } from "../../../ui/combobox";
import { RadioDot } from "../../../ui/radio-group";
import { BoolValue } from "../../../value/bool-value";
import {
	OptionClearButton,
	OptionEmpty,
	OptionSearchInput,
	useOptionComboboxProps,
} from "./option-combobox";
import type {
	KindLabelProps,
	KindPanelProps,
	UiFilterOption,
	UiKindHandler,
} from "./types";

/**
 * "Yes" / "No" option list, with the search input and the clear button
 * of the other option panels. A pick commits and dismisses the popover.
 * The vocabulary is fixed, so callers never provide an `options` list.
 */
function BooleanPanel({
	field,
	current,
	onApply,
	onClear,
	onBack,
}: KindPanelProps<"boolean", boolean | null>) {
	const yes = t`Yes`;
	const no = t`No`;
	const options = useMemo<UiFilterOption[]>(
		() => [
			{ value: "true", label: yes },
			{ value: "false", label: no },
		],
		[yes, no],
	);
	const comboboxProps = useOptionComboboxProps({ options });
	const selected = current.value === null ? null : String(current.value);

	return (
		<Combobox
			{...comboboxProps}
			value={selected}
			onValueChange={(next) => {
				if (next === null || next === selected) return;
				onApply({
					kind: "boolean",
					key: field.key,
					operator: "is",
					value: next === "true",
				});
			}}
		>
			<OptionSearchInput label={field.label} onBack={onBack} />
			<OptionEmpty />
			<ComboboxList className="overflow-x-hidden p-0">
				{(option: UiFilterOption) => (
					<ComboboxListItem key={option.value} value={option.value}>
						<RadioDot checked={option.value === selected} />
						<span>{option.label}</span>
					</ComboboxListItem>
				)}
			</ComboboxList>
			{current.value !== null && (
				<OptionClearButton onClear={onClear}>
					{t`Clear ${field.label.toLowerCase()}`}
				</OptionClearButton>
			)}
		</Combobox>
	);
}

function BooleanLabel({ entry }: KindLabelProps<"boolean", boolean | null>) {
	// `variant="text"` over the cell-default glyph: filter chips sit in
	// their own labeled context (the field label is the chip prefix) and
	// "Yes" / "No" reads better there than "✓" / "−".
	return <BoolValue value={entry.value} variant="text" />;
}

export const booleanUiHandler: UiKindHandler<"boolean", boolean | null> = {
	kind: "boolean",
	defaultOperator: "is",
	operators: [{ value: "is", label: msg`is` }],
	emptyValue: () => null,
	Panel: BooleanPanel,
	Label: BooleanLabel,
};
