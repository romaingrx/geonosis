import { plural, t } from "@lingui/core/macro";
import { ShowMoreButton } from "./show-more-button";

export interface ShowMoreFieldsButtonProps {
	/** The number of fields that show only when the list is open. */
	hidden: number;
	expanded: boolean;
	onToggle: () => void;
}

/** The {@link ShowMoreButton} of a list of fields. It shows nothing when
 *  no field is hidden. */
export function ShowMoreFieldsButton({
	hidden,
	expanded,
	onToggle,
}: ShowMoreFieldsButtonProps) {
	if (hidden === 0) return null;
	return (
		<ShowMoreButton expanded={expanded} onToggle={onToggle}>
			{expanded
				? t`Show fewer fields`
				: plural(hidden, {
						one: "Show # more field",
						other: "Show # more fields",
					})}
		</ShowMoreButton>
	);
}
