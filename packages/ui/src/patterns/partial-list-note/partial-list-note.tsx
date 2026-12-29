import { t } from "@lingui/core/macro";
import { Text } from "../../components/text";

export interface PartialListNoteProps {
	shown: number;
	total: number;
}

/** Tells the reader that the page does not hold every record. */
export function PartialListNote({ shown, total }: PartialListNoteProps) {
	if (total <= shown) {
		return null;
	}
	return (
		<Text as="p" data-slot="partial-list-note" size="caption" tone="muted">
			{t`Showing ${shown} of ${total}.`}
		</Text>
	);
}
