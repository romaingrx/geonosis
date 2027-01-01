import type { Comment } from "@geonosis/logic/issues";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { useLingui } from "@lingui/react/macro";
import { describeDifference } from "../../maps/difference";

/** What a comment is about, as its author read it. */
export function PartWords({
	comment: { about, words },
}: {
	comment: Pick<Comment, "about" | "words">;
}) {
	const { i18n } = useLingui();
	if (about.kind === "map_change") {
		const { text, label } = describeDifference(about.difference, i18n);
		return `${text} (${i18n._(label)})`;
	}
	const { cover } = about;
	return (
		<InlineMarkdown
			source={cover.kind === "promise" ? cover.text : (words ?? cover.id)}
		/>
	);
}
