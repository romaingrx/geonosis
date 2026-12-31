export const mapKeys = {
	list: () => ["maps", "list"] as const,
	detail: (product: string) => ["maps", "detail", product] as const,
};
