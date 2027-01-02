import {
	type Comment,
	type CommentPart,
	type CommentTarget,
	partKey,
} from "@geonosis/logic/comments";
import { useState } from "react";

/** A comment that a person writes now. It outlives a part that changes. */
export type CommentDraft = CommentTarget & {
	/** Names the part, as the person read it. */
	name: string;
	/** Null until something is written. */
	text: string | null;
};

/** The thread of a comment can stand in the change and in the history at once. */
export type ThreadPlace = "change" | "history";

/** A reply that a person writes now. */
interface ReplyDraft extends Pick<CommentDraft, "text"> {
	/** The one thread on the page that shows its box. */
	place: ThreadPlace;
}

/** The comments on a page, and what a person writes now. */
export interface Comments {
	/** From old to new, also those that are resolved. */
	all: ReadonlyArray<Comment>;
	/** The keys of the queries on this page that show them. */
	shownBy: readonly (readonly unknown[])[];
	drafts: ReadonlyArray<CommentDraft>;
	write: (draft: CommentDraft) => void;
	drop: (about: CommentPart) => void;
	/** The unsent replies by the id of their comment. */
	replies: ReadonlyMap<string, ReplyDraft>;
	writeReply: (comment: string, reply: ReplyDraft) => void;
	dropReply: (comment: string) => void;
	hasUnsent: boolean;
}

/** On the page of an issue, whose parts take comments too. */
export interface IssueComments extends Comments {
	issue: number;
}

export function useComments({
	all,
	shownBy,
}: Pick<Comments, "all" | "shownBy">): Comments {
	const [drafts, setDrafts] = useState<ReadonlyArray<CommentDraft>>([]);
	const [replies, setReplies] = useState<Comments["replies"]>(new Map());
	const without = (
		written: ReadonlyArray<CommentDraft>,
		about: CommentPart,
	): ReadonlyArray<CommentDraft> =>
		written.filter((draft) => partKey(draft.about) !== partKey(about));
	return {
		all,
		shownBy,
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
