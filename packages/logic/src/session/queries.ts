import type { Client } from "@geonosis/api/client";
import { getSession } from "@geonosis/api/sdk";
import type { Session } from "@geonosis/api/types";
import { zGetSessionResponse } from "@geonosis/api/zod";
import type { QueryClient } from "@tanstack/react-query";
import { sdkQuery } from "../clients";
import { isNotSignedInError } from "../errors";
import { sessionKeys } from "./keys";

function sessionQueryOptions(client: Client) {
	return sdkQuery({
		queryKey: sessionKeys.current,
		schema: zGetSessionResponse,
		send: (signal) => getSession({ client, signal }),
		// `forgetSession` needs it as long as the app is open.
		gcTime: Number.POSITIVE_INFINITY,
	});
}

/** Who is signed in, or `null` for nobody. */
export async function findSession(
	client: Client,
	queryClient: QueryClient,
): Promise<Session | null> {
	try {
		return await queryClient.query({
			...sessionQueryOptions(client),
			staleTime: "static",
		});
	} catch (error) {
		if (isNotSignedInError(error)) return null;
		throw error;
	}
}

/** Whether there was a session to forget. */
export function forgetSession(queryClient: QueryClient): boolean {
	const queryKey = sessionKeys.current;
	if (queryClient.getQueryData(queryKey) === undefined) return false;
	queryClient.removeQueries({ queryKey });
	return true;
}
