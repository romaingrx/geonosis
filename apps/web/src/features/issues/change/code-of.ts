import type { DecisionSubject, PartDifference } from "@geonosis/logic/issues";

/** The code that a question is about, which only a merge has. */
export const codeOf = (
	subject: DecisionSubject,
): ReadonlyArray<PartDifference> =>
	subject.kind === "merge" ? subject.code : [];
