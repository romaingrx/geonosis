import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";

export interface Draft extends Pick<Decision, "id" | "question"> {
	reason: string;
}

/** The reasons that a person typed and that nobody has saved. They outlive their
 *  question, which can be answered or change while the person writes. */
export function useDrafts() {
	const [drafts, setDrafts] = useState<ReadonlyArray<Draft>>([]);
	const discard = (id: string) =>
		setDrafts((all) => all.filter((draft) => draft.id !== id));
	const write = ({ id, question }: Decision, reason: string | null) =>
		setDrafts((all) => {
			const others = all.filter((draft) => draft.id !== id);
			return reason === null ? others : [...others, { id, question, reason }];
		});
	return { drafts, write, discard };
}
