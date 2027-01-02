import {
	type Comment,
	type CommentPart,
	type DocumentText,
	type RunSource,
	partKey,
	textKey,
} from "@geonosis/logic/comments";
import type { CommentDraft, Comments } from "./use-comments";

type Passage = Extract<CommentPart, { kind: "passage" }>;

/** What people say about the same words of a text. */
export interface WordThread {
	key: string;
	about: Passage;
	/** Empty while a person writes the first one. */
	comments: ReadonlyArray<Comment>;
	draft: CommentDraft | undefined;
	isResolved: boolean;
}

/** The threads on one text: the open ones together for the same words, and
 *  each resolved one on its own. */
export function wordThreads(
	{ all, drafts }: Pick<Comments, "all" | "drafts">,
	text: RunSource | DocumentText,
): WordThread[] {
	const key = textKey(text);
	const isHere = (about: CommentPart): about is Passage =>
		about.kind === "passage" && textKey(about.source) === key;
	const open = new Map<string, WordThread>();
	const resolved: WordThread[] = [];
	const openOn = (about: Passage): WordThread =>
		open.get(partKey(about)) ?? {
			key: partKey(about),
			about,
			comments: [],
			draft: undefined,
			isResolved: false,
		};
	for (const comment of all) {
		const { id, about } = comment;
		if (!isHere(about)) continue;
		const thread = openOn(about);
		if (comment.resolved)
			resolved.push({
				...thread,
				key: id,
				comments: [comment],
				isResolved: true,
			});
		else
			open.set(thread.key, {
				...thread,
				comments: [...thread.comments, comment],
			});
	}
	for (const draft of drafts) {
		if (!isHere(draft.about)) continue;
		const thread = openOn(draft.about);
		open.set(thread.key, { ...thread, draft });
	}
	return [...open.values(), ...resolved];
}

/** The comment and the replies that a person writes in a thread. */
export const unsentIn = (
	{ replies }: Pick<Comments, "replies">,
	{ draft, comments }: WordThread,
) =>
	[draft, ...comments.map(({ id }) => replies.get(id))].filter(
		(one) => one !== undefined,
	);
