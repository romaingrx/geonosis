import { ActivityNote } from "@geonosis/ui/components/activity";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Trans } from "@lingui/react/macro";
import { PartWords } from "../../comments/part-words";
import { AuthorBullet } from "./author-bullet";
import type { LineProps } from "./line";

export function CommentedLine({
	author,
	at,
	by,
	change: { comment },
}: LineProps<"commented">) {
	const part = <PartWords comment={comment} />;
	return (
		<ActivityNote
			bullet={<AuthorBullet name={by.name} />}
			time={at}
			header={
				<Trans>
					{author} commented on “{part}”
				</Trans>
			}
		>
			<div className="whitespace-pre-wrap">
				<InlineMarkdown source={comment.text} />
			</div>
		</ActivityNote>
	);
}
