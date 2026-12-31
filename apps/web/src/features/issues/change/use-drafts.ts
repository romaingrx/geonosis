import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";

export interface Draft extends Pick<Decision, "id" | "question"> {
	reason: string;
}

/** Typed reasons that nobody saved. They outlive a question that changes. */
export function useDrafts() {
	const [drafts, setDrafts] = useState<ReadonlyArray<Draft>>([]);
	const write = ({ id, question }: Decision, reason: string | null) =>
		setDrafts((all) => {
			const others = all.filter((draft) => draft.id !== id);
			return reason === null ? others : [...others, { id, question, reason }];
		});
	return { drafts, write };
}
