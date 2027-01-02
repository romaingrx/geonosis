import { ActivityEvent } from "@geonosis/ui/components/activity";
import { markdownLine } from "@geonosis/ui/components/markdown";
import { RestoreIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function CommentReopenedLine({
	author,
	at,
	change: { comment },
}: LineProps<"comment_reopened">) {
	const writer = <strong>{comment.by}</strong>;
	const text = markdownLine(comment.text);
	return (
		<ActivityEvent bullet={<IconBullet icon={RestoreIcon} />} time={at}>
			<Trans>
				{author} reopened the comment of {writer}: {text}
			</Trans>
		</ActivityEvent>
	);
}
