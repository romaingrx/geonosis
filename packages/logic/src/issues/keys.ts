/** A file of a part of a change. */
export interface PartFile {
	/** The question about the merge of the change. */
	decision: string;
	/** The number of the part, from 1. */
	part: number;
	/** The commit before the part, which moves when main does. */
	base: string;
	path: string;
}

export const issueKeys = {
	list: () => ["issues", "list"] as const,
	ofGoal: (goal: number) => ["issues", "of-goal", goal] as const,
	openDecisions: () => ["issues", "open-decisions"] as const,
	detail: (number: number) => ["issues", "detail", number] as const,
	change: (number: number) => [...issueKeys.detail(number), "change"] as const,
	code: (number: number, decision: string) =>
		[...issueKeys.detail(number), "code", decision] as const,
	lineOrigins: (number: number, file: PartFile) =>
		[...issueKeys.code(number, file.decision), "origins", file] as const,
	history: (number: number) =>
		[...issueKeys.detail(number), "history"] as const,
};
