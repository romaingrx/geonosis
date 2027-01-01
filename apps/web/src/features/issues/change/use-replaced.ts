import type { Decision } from "@geonosis/logic/issues";
import { useState } from "react";

/** Tells if this page showed another version of a question before. */
export function useReplaced(decisions: ReadonlyArray<Decision>) {
	const [seen, setSeen] = useState<ReadonlyArray<Decision>>([]);
	const arrived = decisions.filter(
		({ id, state }) =>
			state.kind === "open" && !seen.some((known) => known.id === id),
	);
	if (arrived.length > 0) setSeen([...seen, ...arrived]);
	return ({ subject, version }: Decision) =>
		seen.some(
			(known) =>
				known.subject.kind === subject.kind && known.version !== version,
		);
}
