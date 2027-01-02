const document = (id: string) => ["documents", id] as const;

export const documentKeys = {
	versions: (id: string) => [...document(id), "versions"] as const,
	version: (id: string, number: number) =>
		[...document(id), "version", number] as const,
};
