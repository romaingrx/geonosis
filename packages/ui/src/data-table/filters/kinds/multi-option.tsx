import { msg, t } from "@lingui/core/macro";
import { useMemo, useState } from "react";
import { Combobox } from "../../../ui/combobox";
import { NoValue } from "../../../value/no-value";
import {
	TruncatedValueLabels,
	type ValueLabelEntry,
} from "../../../value/value-label";
import {
	OptionClearButton,
	OptionComboboxBody,
	type OptionSourceExt,
	useOptionComboboxProps,
} from "./option-combobox";
import type {
	KindLabelProps,
	KindPanelProps,
	OptionPillRenderer,
	UiFilterOption,
	UiKindHandler,
} from "./types";

/**
 * Per-kind extension props for `multiOption`: the shared option props
 * plus a pill renderer, called once per selected value. Pages assemble
 * these inline on the field literal (`useActionFilterFields`, …) by
 * spreading reusable preset hooks (`useOrganizationUserFilterPreset`).
 */
export interface MultiOptionFieldExt extends OptionSourceExt {
	renderPill?: OptionPillRenderer;
}

/**
 * Puts the options that were selected when the panel opened before the
 * others, and keeps the order inside each part. A pick while the panel is
 * open does not move its row, so the user finds it again to undo it.
 */
function selectedAtOpenFirst(
	options: ReadonlyArray<UiFilterOption>,
	selectedAtOpen: ReadonlySet<string>,
): UiFilterOption[] {
	return [
		...options.filter((option) => selectedAtOpen.has(option.value)),
		...options.filter((option) => !selectedAtOpen.has(option.value)),
	];
}

function MultiOptionPanel({
	field,
	current,
	onCommit,
	onClear,
	onBack,
}: KindPanelProps<"multiOption", readonly string[], MultiOptionFieldExt>) {
	const selected = current.value;
	// The popover mounts the panel each time it opens.
	const [selectedAtOpen] = useState(() => new Set(selected));
	const options = useMemo(
		() => selectedAtOpenFirst(field.options ?? [], selectedAtOpen),
		[field.options, selectedAtOpen],
	);
	const comboboxProps = useOptionComboboxProps({ ...field, options });

	return (
		<Combobox
			{...comboboxProps}
			multiple
			value={[...selected]}
			onValueChange={(next) => {
				if (next.length === 0) {
					onClear();
					return;
				}
				onCommit({
					kind: "multiOption",
					key: field.key,
					operator: "isAnyOf",
					value: next,
				});
			}}
		>
			<OptionComboboxBody
				field={field}
				isSelected={(value) => selected.includes(value)}
				onBack={onBack}
			/>
			{selected.length > 0 && (
				<OptionClearButton onClear={onClear}>
					{t`Clear ${field.label.toLowerCase()} (${selected.length})`}
				</OptionClearButton>
			)}
		</Combobox>
	);
}

function MultiOptionLabel({
	field,
	entry,
}: KindLabelProps<"multiOption", readonly string[], MultiOptionFieldExt>) {
	if (entry.value.length === 0) return <NoValue />;
	if (field.renderPill) {
		const renderPill = field.renderPill;
		return (
			<span className="inline-flex items-center gap-1">
				{entry.value.map((v, i) => (
					<span key={v} className="inline-flex items-center">
						{renderPill(v)}
						{i < entry.value.length - 1 && (
							<span className="text-muted-foreground">,</span>
						)}
					</span>
				))}
			</span>
		);
	}
	const items: ValueLabelEntry[] = entry.value.map((v) => {
		const option = field.options?.find((o) => o.value === v);
		return {
			label: option?.label ?? v,
			icon: option?.icon,
			iconClassName: option?.iconClassName,
		};
	});
	return <TruncatedValueLabels items={items} />;
}

export const multiOptionUiHandler: UiKindHandler<
	"multiOption",
	readonly string[],
	MultiOptionFieldExt
> = {
	kind: "multiOption",
	defaultOperator: "isAnyOf",
	operators: [{ value: "isAnyOf", label: msg`is any of` }],
	emptyValue: () => [],
	Panel: MultiOptionPanel,
	Label: MultiOptionLabel,
};
