import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";

export interface Draft extends Pick<Decision, "id" | "question"> {
	/** Null when an answer without own words was not saved. */
	words: string | null;
}

/** Unsent answers, which outlive a question that changes. */
export function useDrafts() {
	const [drafts, setDrafts] = useState<ReadonlyArray<Draft>>([]);
	const drop = ({ id }: Decision) =>
		setDrafts((all) => all.filter((draft) => draft.id !== id));
	const keep = ({ id, question }: Decision, words: string | null) =>
		setDrafts((all) => [
			...all.filter((draft) => draft.id !== id),
			{ id, question, words },
		]);
	return { drafts, keep, drop };
}
