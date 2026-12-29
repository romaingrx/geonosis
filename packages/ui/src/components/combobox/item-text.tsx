import { Text } from "../text";

export interface ComboboxItemTextProps {
	label: string;
	description: string | null;
}

/** The label and the optional second line of one list row. */
export function ComboboxItemText({
	label,
	description,
}: ComboboxItemTextProps) {
	return (
		<>
			<Text as="span" weight="medium" className="truncate">
				{label}
			</Text>
			{description && (
				<Text as="span" size="caption" tone="muted" className="truncate">
					{description}
				</Text>
			)}
		</>
	);
}
