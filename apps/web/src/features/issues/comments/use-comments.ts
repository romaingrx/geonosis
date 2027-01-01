import type { Client } from "@geonosis/api/client";
import type { Comment, CommentPart } from "@geonosis/logic/issues";
import { useState } from "react";
import { partKey } from "./part-key";

/** A comment that a person writes now. It outlives a part that changes. */
export interface CommentDraft {
	about: CommentPart;
	/** Names the part, as the person read it. */
	name: string;
	/** Null until something is written. */
	text: string | null;
}

/** The open comments of an issue, and those that a person writes now. */
export interface Comments {
	client: Client;
	issue: number;
	/** From old to new. */
	open: ReadonlyArray<Comment>;
	drafts: ReadonlyArray<CommentDraft>;
	write: (draft: CommentDraft) => void;
	drop: (about: CommentPart) => void;
}

export function useComments({
	client,
	issue,
	open,
}: Pick<Comments, "client" | "issue" | "open">): Comments {
	const [drafts, setDrafts] = useState<ReadonlyArray<CommentDraft>>([]);
	const without = (
		all: ReadonlyArray<CommentDraft>,
		about: CommentPart,
	): ReadonlyArray<CommentDraft> =>
		all.filter((draft) => partKey(draft.about) !== partKey(about));
	return {
		client,
		issue,
		open,
		drafts,
		write: (draft) => setDrafts((all) => [...without(all, draft.about), draft]),
		drop: (about) => setDrafts((all) => without(all, about)),
	};
}
