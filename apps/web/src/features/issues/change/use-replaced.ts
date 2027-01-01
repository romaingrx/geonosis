import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";

/** Tells if a question took the place of one that this page showed. */
export function useReplaced(decisions: ReadonlyArray<Decision>) {
	const [seen, setSeen] = useState<ReadonlyArray<Decision>>([]);
	const arrived = decisions.filter(
		({ id, state }) =>
			state.kind === "open" && !seen.some((known) => known.id === id),
	);
	if (arrived.length > 0) setSeen([...seen, ...arrived]);
	const gone = seen.filter(({ id }) => !decisions.some((d) => d.id === id));
	return ({ subject }: Decision) =>
		gone.some((known) => known.subject.kind === subject.kind);
}
