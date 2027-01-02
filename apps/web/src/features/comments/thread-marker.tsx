import type { Comment } from "@geonosis/logic/comments";
import { PersonAvatar, personInitials } from "@geonosis/ui/components/person";
import { EditIcon } from "@geonosis/ui/icons";

interface ThreadMarkerProps {
	comments: ReadonlyArray<Comment>;
	/** Whether it holds words that a person did not send. */
	isWriting: boolean;
}

export const countMessages = (comments: ReadonlyArray<Comment>) =>
	comments.reduce((count, { replies }) => count + 1 + replies.length, 0);

/** Who started a thread and how long it is, on one line of the text. */
export function ThreadMarker({ comments, isWriting }: ThreadMarkerProps) {
	const [first] = comments;
	return (
		<>
			{first ? (
				<>
					<PersonAvatar initials={personInitials(first.by)} />
					{countMessages(comments)}
				</>
			) : null}
			{isWriting || !first ? <EditIcon className="ml-1 size-3" /> : null}
		</>
	);
}
