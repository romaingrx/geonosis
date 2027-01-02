import type { Client } from "@geonosis/api/client";
import { getRunCode } from "@geonosis/api/sdk";
import { zGetRunCodeResponse } from "@geonosis/api/zod";
import { sdkGrowingQuery } from "../clients";
import { runKeys } from "./keys";
import { NO_CODE, withPage } from "./live-code";

const REFRESH_INTERVAL_MS = 5000;
/** The most that the server gives at once. */
const PAGE_ITEMS = 100;

/** The code of a build, also while its agent changes it. */
export function runCodeQueryOptions(client: Client, run: string) {
	return sdkGrowingQuery({
		queryKey: runKeys.code(run),
		schema: zGetRunCodeResponse,
		send: (cursor, signal) =>
			getRunCode({
				client,
				path: { id: run },
				query: { cursor, limit: PAGE_ITEMS },
				signal,
			}),
		start: NO_CODE,
		add: withPage,
		refetchInterval: ({ state }) =>
			state.data?.isComplete ? false : REFRESH_INTERVAL_MS,
	});
}
