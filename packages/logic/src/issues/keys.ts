export const issueKeys = {
	list: () => ["issues", "list"] as const,
	openDecisions: () => ["issues", "open-decisions"] as const,
	detail: (number: number) => ["issues", "detail", number] as const,
	change: (number: number) => [...issueKeys.detail(number), "change"] as const,
	history: (number: number) =>
		[...issueKeys.detail(number), "history"] as const,
};
