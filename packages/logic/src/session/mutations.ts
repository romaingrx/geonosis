import type { Client } from "@geonosis/api/client";
import { endSession } from "@geonosis/api/sdk";
import { zEndSessionResponse } from "@geonosis/api/zod";
import type { QueryClient } from "@tanstack/react-query";
import { toRequestResult } from "../clients";
import { isNotSignedInError } from "../errors";
import { buildEntityMutation } from "../mutations";

/** Nothing that the person saw stays in this tab. */
export function signOutMutation(client: Client, queryClient: QueryClient) {
	return buildEntityMutation<void, void>(queryClient, {
		mutationFn: async () => {
			const { error } = await toRequestResult(
				endSession({ client }),
				zEndSessionResponse,
			);
			// It ended before, so the person is where they want to be.
			if (error !== undefined && !isNotSignedInError(error)) throw error;
		},
		cacheUpdate: () => queryClient.clear(),
	});
}
