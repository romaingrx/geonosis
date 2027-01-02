import type { OpenDecision } from "@geonosis/api/types";

/** The goal that waits with this question, also when it is about an issue. */
export const goalOf = ({ goal, issue }: OpenDecision): number | null =>
	goal ?? issue.goal;
