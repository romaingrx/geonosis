export const runKeys = {
	code: (run: string) => ["runs", "detail", run, "code"] as const,
};
