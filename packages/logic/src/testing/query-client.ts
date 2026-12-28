import { QueryClient } from "@tanstack/react-query";

/** A query client that never retries and keeps nothing between tests. */
export function createTestQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 0 },
			mutations: { retry: false },
		},
	});
}
