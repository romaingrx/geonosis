import type { Decision, PartDifference } from "@geonosis/logic/issues";

/** The part of a change that a person looks at. */
export interface ShownPart {
	/** The question about the merge of the change. */
	decision: Decision["id"];
	/** Its number, from 1. */
	number: number;
	difference: PartDifference;
}
