import type { Comment } from "@geonosis/logic/comments";
import { useLingui } from "@lingui/react/macro";
import { CommentThread } from "./comment-thread";
import type { Comments, ThreadPlace } from "./use-comments";

interface CommentThreadsProps {
	comments: Comments;
	shown: ReadonlyArray<Comment>;
	place: ThreadPlace;
	onResolved: () => void;
	onReopened?: () => void;
}

export function CommentThreads({
	comments,
	shown,
	place,
	onResolved,
	onReopened,
}: CommentThreadsProps) {
	const { t } = useLingui();
	if (shown.length === 0) return null;
	return (
		<ul
			aria-label={t`Comments`}
			className="flex flex-col gap-2 pt-2 in-data-[slot=note]:gap-4 in-data-[slot=note]:pt-0"
		>
			{shown.map((comment) => (
				<li key={comment.id}>
					<CommentThread
						comments={comments}
						comment={comment}
						place={place}
						onResolved={onResolved}
						onReopened={onReopened}
					/>
				</li>
			))}
		</ul>
	);
}
