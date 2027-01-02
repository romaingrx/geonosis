import type { Client } from "@geonosis/api/client";
import { listDocumentComments } from "@geonosis/api/sdk";
import { zListDocumentCommentsResponse } from "@geonosis/api/zod";
import { sdkQuery } from "../clients";
import { commentKeys } from "./keys";

/** Another person can answer at any time. */
const REFRESH_INTERVAL_MS = 5000;

export function documentCommentsQueryOptions(client: Client, id: string) {
	return sdkQuery({
		queryKey: commentKeys.ofDocument(id),
		schema: zListDocumentCommentsResponse,
		send: (signal) => listDocumentComments({ client, path: { id }, signal }),
		refetchInterval: REFRESH_INTERVAL_MS,
	});
}
