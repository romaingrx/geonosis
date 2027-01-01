import { isTransientError } from "@geonosis/logic/errors";
import { QueryClient } from "@tanstack/react-query";

export function createQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				// The default waits for a connection and shows no error meanwhile.
				networkMode: "always",
				// `always` turns this off.
				refetchOnReconnect: true,
				retry: (failures, error) => failures < 1 && isTransientError(error),
			},
			mutations: { networkMode: "always" },
		},
	});
}
