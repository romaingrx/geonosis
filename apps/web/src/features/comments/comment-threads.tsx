import type { Comment } from "@geonosis/logic/comments";
import { cn } from "@geonosis/ui/lib/utils";
import { useLingui } from "@lingui/react/macro";
import { CommentThread } from "./comment-thread";
import type { Comments, ThreadPlace } from "./use-comments";

interface CommentThreadsProps {
	comments: Comments;
	shown: ReadonlyArray<Comment>;
	place: ThreadPlace;
	/** Without a card of its own, for a window. */
	isBare?: boolean;
	onResolved: () => void;
	onReopened?: () => void;
}

export function CommentThreads({
	comments,
	shown,
	place,
	isBare = false,
	onResolved,
	onReopened,
}: CommentThreadsProps) {
	const { t } = useLingui();
	if (shown.length === 0) return null;
	return (
		<ul
			aria-label={t`Comments`}
			className={cn("flex flex-col", isBare ? "gap-4" : "gap-2 pt-2")}
		>
			{shown.map((comment) => (
				<li key={comment.id}>
					<CommentThread
						comments={comments}
						comment={comment}
						place={place}
						isBare={isBare}
						onResolved={onResolved}
						onReopened={onReopened}
					/>
				</li>
			))}
		</ul>
	);
}
