import { ActivityEvent } from "@geonosis/ui/components/activity";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { CheckIcon } from "@geonosis/ui/icons";
import { Trans } from "@lingui/react/macro";
import { IconBullet } from "./icon-bullet";
import type { LineProps } from "./line";

export function CommentResolvedLine({
	author,
	at,
	change: { comment },
}: LineProps<"comment_resolved">) {
	const writer = <strong>{comment.by}</strong>;
	const text = <InlineMarkdown source={comment.text} />;
	return (
		<ActivityEvent bullet={<IconBullet icon={CheckIcon} />} time={at}>
			<Trans>
				{author} resolved the comment of {writer}: {text}
			</Trans>
		</ActivityEvent>
	);
}
