import { t } from "@lingui/core/macro";
import { Text } from "../text";

/** Says that a view shows only the start of a long file. */
export function PartialFileNote() {
	return (
		<Text as="p" tone="muted" className="p-4 text-center">
			{t`Only the start of this file shows. Download the file to see all of it.`}
		</Text>
	);
}
