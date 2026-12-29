export const issueKeys = {
	list: () => ["issues", "list"] as const,
	detail: (number: number) => ["issues", "detail", number] as const,
};
