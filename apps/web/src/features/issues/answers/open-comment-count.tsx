import type { Comment } from "@geonosis/logic/comments";
import { Text } from "@geonosis/ui/components/text";
import { Plural } from "@lingui/react/macro";

/** Nothing when no comment is open. */
export function OpenCommentCount({
	comments,
}: {
	comments: ReadonlyArray<Comment>;
}) {
	const openComments = comments.filter(({ resolved }) => !resolved).length;
	if (openComments === 0) return null;
	return (
		<Text as="span" size="caption" tone="muted">
			<Plural
				value={openComments}
				one="# open comment"
				other="# open comments"
			/>
		</Text>
	);
}
