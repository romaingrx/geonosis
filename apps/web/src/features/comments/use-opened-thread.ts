import { type CommentTarget, partKey } from "@geonosis/logic/comments";
import { useState } from "react";
import type { Comments } from "./use-comments";
import type { WordThread } from "./word-threads";

/** The one thread of a text that is open beside its words. */
export function useOpenedThread(
	comments: Comments,
	threads: ReadonlyArray<WordThread>,
) {
	const [opened, setOpened] = useState<string | null>(null);
	/** Also drops the boxes that stayed empty, which are not worth a marker. */
	const change = (next: string | null) => {
		const left = threads.find(({ key }) => key === opened && key !== next);
		if (left?.draft?.text === null) comments.drop(left.about);
		for (const { id } of left?.comments ?? [])
			if (comments.replies.get(id)?.text === null) comments.dropReply(id);
		setOpened(next);
	};
	/** Opens the box for a comment, with the words that a person wrote before. */
	const write = (target: CommentTarget, name: string) => {
		const part = partKey(target.about);
		if (!comments.drafts.some(({ about }) => partKey(about) === part))
			comments.write({ ...target, name, text: null });
		setOpened(part);
	};
	return { opened, open: setOpened, change, write };
}
