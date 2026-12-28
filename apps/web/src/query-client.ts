import { isTransientError } from "@geonosis/logic/errors";
import { QueryClient } from "@tanstack/react-query";

export function createQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				retry: (failures, error) => failures < 1 && isTransientError(error),
			},
		},
	});
}
