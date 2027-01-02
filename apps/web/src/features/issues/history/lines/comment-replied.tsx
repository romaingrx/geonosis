import { ActivityNote } from "@geonosis/ui/components/activity";
import { markdownLine, MarkdownView } from "@geonosis/ui/components/markdown";
import { Trans } from "@lingui/react/macro";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function CommentRepliedLine({
	author,
	at,
	by,
	change: { comment, reply },
}: LineProps<"comment_replied">) {
	const writer = <strong>{comment.by}</strong>;
	const text = markdownLine(comment.text);
	return (
		<ActivityNote
			bullet={<AuthorBullet name={by.name} />}
			time={at}
			header={
				<Trans>
					{author} replied to the comment of {writer}: {text}
				</Trans>
			}
		>
			<MarkdownView source={reply.text} />
		</ActivityNote>
	);
}
