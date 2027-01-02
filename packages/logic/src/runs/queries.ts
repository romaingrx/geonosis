import type { Client } from "@geonosis/api/client";
import { getRunCode } from "@geonosis/api/sdk";
import { zGetRunCodeResponse } from "@geonosis/api/zod";
import { SAVED, sdkGrowingQuery } from "../clients";
import { runKeys } from "./keys";
import { NO_CODE, withPage } from "./live-code";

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
		changesWith: [SAVED, { kind: "code", run }],
	});
}
