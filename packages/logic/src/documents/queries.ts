import type { Client } from "@geonosis/api/client";
import { getVersion, listVersions } from "@geonosis/api/sdk";
import { zGetVersionResponse, zListVersionsResponse } from "@geonosis/api/zod";
import { SAVED, sdkQuery } from "../clients";
import { documentKeys } from "./keys";

export function versionsQueryOptions(client: Client, id: string) {
	return sdkQuery({
		queryKey: documentKeys.versions(id),
		schema: zListVersionsResponse,
		send: (signal) => listVersions({ client, path: { id }, signal }),
		changesWith: [SAVED],
	});
}

/** A version never changes, so it is read once. */
export function versionQueryOptions(
	client: Client,
	id: string,
	number: number,
) {
	return {
		...sdkQuery({
			queryKey: documentKeys.version(id, number),
			schema: zGetVersionResponse,
			send: (signal) => getVersion({ client, path: { id, number }, signal }),
		}),
		staleTime: "static" as const,
	};
}
