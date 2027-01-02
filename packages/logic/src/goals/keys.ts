export const goalKeys = {
	list: () => ["goals", "list"] as const,
	detail: (number: number) => ["goals", "detail", number] as const,
};
