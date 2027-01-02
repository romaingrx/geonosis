import {
	type Comment,
	type CommentPart,
	partKey,
} from "@geonosis/logic/issues";
import { useState } from "react";

/** A comment that a person writes now. It outlives a part that changes. */
export interface CommentDraft {
	about: CommentPart;
	/** Names the part, as the person read it. */
	name: string;
	/** Null until something is written. */
	text: string | null;
}

/** The thread of a comment can stand in the change and in the history at once. */
export type ThreadPlace = "change" | "history";

/** A reply that a person writes now. */
interface ReplyDraft extends Pick<CommentDraft, "text"> {
	/** The one thread on the page that shows its box. */
	place: ThreadPlace;
}

/** The comments of an issue, and what a person writes now. */
export interface Comments {
	issue: number;
	/** From old to new, also those that are resolved. */
	all: ReadonlyArray<Comment>;
	drafts: ReadonlyArray<CommentDraft>;
	write: (draft: CommentDraft) => void;
	drop: (about: CommentPart) => void;
	/** The unsent replies by the id of their comment. */
	replies: ReadonlyMap<string, ReplyDraft>;
	writeReply: (comment: string, reply: ReplyDraft) => void;
	dropReply: (comment: string) => void;
	hasUnsent: boolean;
}

export function useComments({
	issue,
	all,
}: Pick<Comments, "issue" | "all">): Comments {
	const [drafts, setDrafts] = useState<ReadonlyArray<CommentDraft>>([]);
	const [replies, setReplies] = useState<Comments["replies"]>(new Map());
	const without = (
		written: ReadonlyArray<CommentDraft>,
		about: CommentPart,
	): ReadonlyArray<CommentDraft> =>
		written.filter((draft) => partKey(draft.about) !== partKey(about));
	return {
		issue,
		all,
		drafts,
		write: (draft) =>
			setDrafts((written) => [...without(written, draft.about), draft]),
		drop: (about) => setDrafts((written) => without(written, about)),
		replies,
		writeReply: (comment, reply) =>
			setReplies((written) => new Map(written).set(comment, reply)),
		dropReply: (comment) =>
			setReplies(
				(written) => new Map([...written].filter(([id]) => id !== comment)),
			),
		hasUnsent: [...drafts, ...replies.values()].some(
			({ text }) => text !== null,
		),
	};
}
