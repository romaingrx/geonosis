import type { Client } from "@geonosis/api/client";
import { listDocumentComments } from "@geonosis/api/sdk";
import { zListDocumentCommentsResponse } from "@geonosis/api/zod";
import { SAVED, sdkQuery } from "../clients";
import { commentKeys } from "./keys";

export function documentCommentsQueryOptions(client: Client, id: string) {
	return sdkQuery({
		queryKey: commentKeys.ofDocument(id),
		schema: zListDocumentCommentsResponse,
		send: (signal) => listDocumentComments({ client, path: { id }, signal }),
		changesWith: [SAVED],
	});
}
