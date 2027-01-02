import type { Client } from "@geonosis/api/client";
import { getMap, listMaps } from "@geonosis/api/sdk";
import { zGetMapResponse, zListMapsResponse } from "@geonosis/api/zod";
import { SAVED, sdkPagesQuery, sdkQueryOrNull } from "../clients";
import { mapKeys } from "./keys";

/** Null for a product without a saved map. */
export function mapQueryOptions(client: Client, product: string) {
	return sdkQueryOrNull({
		queryKey: mapKeys.detail(product),
		schema: zGetMapResponse,
		send: (signal) => getMap({ client, path: { product }, signal }),
		changesWith: [SAVED],
	});
}

export function mapListQueryOptions(client: Client) {
	return sdkPagesQuery({
		queryKey: mapKeys.list(),
		schema: zListMapsResponse,
		send: (cursor, signal) => listMaps({ client, query: { cursor }, signal }),
		changesWith: [SAVED],
	});
}
