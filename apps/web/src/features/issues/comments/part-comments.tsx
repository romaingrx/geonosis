import type { CommentPart } from "@geonosis/logic/issues";
import { CommentForm } from "./comment-form";
import { CommentList } from "./comment-list";
import { partKey } from "./part-key";
import type { Comments } from "./use-comments";

interface PartCommentsProps {
	comments: Comments;
	about: CommentPart;
	/** Gives the focus another place when a comment or the form goes away. */
	onDone: () => void;
}

/** The open comments on one part, and the one that a person writes now. */
export function PartComments({ comments, about, onDone }: PartCommentsProps) {
	const key = partKey(about);
	const draft = comments.drafts.find((one) => partKey(one.about) === key);
	return (
		<>
			<CommentList
				comments={comments}
				shown={comments.open.filter((one) => partKey(one.about) === key)}
				onResolved={onDone}
			/>
			{draft ? (
				<CommentForm
					comments={comments}
					draft={draft}
					onClose={() => {
						comments.drop(about);
						onDone();
					}}
				/>
			) : null}
		</>
	);
}
