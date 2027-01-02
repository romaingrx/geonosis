import type { Comment } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";
import { CommentThread } from "./comment-thread";
import type { Comments } from "./use-comments";

interface CommentThreadsProps {
	comments: Comments;
	shown: ReadonlyArray<Comment>;
	onResolved?: () => void;
}

export function CommentThreads({
	comments,
	shown,
	onResolved,
}: CommentThreadsProps) {
	const { t } = useLingui();
	if (shown.length === 0) return null;
	return (
		<ul aria-label={t`Comments`} className="flex flex-col gap-2 pt-2">
			{shown.map((comment) => (
				<li key={comment.id}>
					<CommentThread
						comments={comments}
						comment={comment}
						onResolved={onResolved}
					/>
				</li>
			))}
		</ul>
	);
}
