export const conversationKeys = {
	run: (run: string) => ["conversations", run] as const,
	messages: (run: string) => ["conversations", run, "messages"] as const,
};
