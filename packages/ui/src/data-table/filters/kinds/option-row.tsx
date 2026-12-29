import { Text } from "../../../components/text";
import { ValueLabel } from "../../../value/value-label";
import type { OptionRowRenderer, UiFilterOption } from "./types";

/** Row body for `multiOption` panels: the field's
 *  `renderOption` slot or icon + label, then the facet count. */
export function OptionRow({
	option,
	isSelected,
	count,
	renderOption,
}: {
	option: UiFilterOption;
	isSelected: boolean;
	count?: number;
	renderOption?: OptionRowRenderer;
}) {
	return (
		<>
			{renderOption ? (
				<div className="flex-1">{renderOption(option, { isSelected })}</div>
			) : (
				<ValueLabel
					icon={option.icon}
					iconSize="size-4"
					iconClassName={option.iconClassName}
					className="flex-1"
				>
					{option.label}
				</ValueLabel>
			)}
			{count !== undefined && (
				<Text as="span" size="caption" tone="muted" tabular>
					{count}
				</Text>
			)}
		</>
	);
}
