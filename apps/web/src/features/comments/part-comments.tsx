import {
	type Comment,
	type CommentPart,
	partKey,
} from "@geonosis/logic/comments";
import { CommentForm } from "./comment-form";
import { CommentThreads } from "./comment-threads";
import type { Comments, ThreadPlace } from "./use-comments";

interface PartCommentsProps {
	comments: Comments;
	about: CommentPart;
	/** Those on this part. */
	shown: ReadonlyArray<Comment>;
	place: ThreadPlace;
	/** Without a card of its own, for a window. */
	isBare?: boolean;
	/** Gives the focus another place when a comment or the form goes away. */
	onDone: () => void;
}

/** The comments on one part, and the one that a person writes now. */
export function PartComments({
	comments,
	about,
	shown,
	place,
	isBare = false,
	onDone,
}: PartCommentsProps) {
	const key = partKey(about);
	const draft = comments.drafts.find((one) => partKey(one.about) === key);
	return (
		<>
			<CommentThreads
				comments={comments}
				shown={shown}
				place={place}
				isBare={isBare}
				onResolved={onDone}
			/>
			{draft ? (
				<div className={isBare ? undefined : "pt-2"}>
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
