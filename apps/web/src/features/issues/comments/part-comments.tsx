import {
	type Comment,
	type CommentPart,
	partKey,
} from "@geonosis/logic/issues";
import { CommentForm } from "./comment-form";
import { CommentThreads } from "./comment-threads";
import type { Comments } from "./use-comments";

interface PartCommentsProps {
	comments: Comments;
	about: CommentPart;
	/** Those on this part. */
	shown: ReadonlyArray<Comment>;
	/** Gives the focus another place when a comment or the form goes away. */
	onDone: () => void;
}

/** The comments on one part, and the one that a person writes now. */
export function PartComments({
	comments,
	about,
	shown,
	onDone,
}: PartCommentsProps) {
	const key = partKey(about);
	const draft = comments.drafts.find((one) => partKey(one.about) === key);
	return (
		<>
			<CommentThreads comments={comments} shown={shown} onResolved={onDone} />
			{draft ? (
				<div className="pt-2">
					<CommentForm
						comments={comments}
						draft={draft}
						onClose={() => {
							comments.drop(about);
							onDone();
						}}
					/>
				</div>
			) : null}
		</>
	);
}
