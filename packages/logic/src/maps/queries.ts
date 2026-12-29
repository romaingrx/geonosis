import type { Client } from "@geonosis/api/client";
import { getMap, listMaps } from "@geonosis/api/sdk";
import type { PageProductMap, ProductMap } from "@geonosis/api/types";
import { zGetMapResponse, zListMapsResponse } from "@geonosis/api/zod";
import {
	type InfiniteData,
	infiniteQueryOptions,
	queryOptions,
} from "@tanstack/react-query";
import { unwrapSdk } from "../clients";
import { isNotFoundError, type RequestError } from "../errors";
import { mapKeys } from "./keys";

/** Null for a product without a saved map. */
export function mapQueryOptions(client: Client, product: string) {
	return queryOptions<
		ProductMap | null,
		RequestError,
		ProductMap | null,
		ReturnType<typeof mapKeys.detail>
	>({
		queryKey: mapKeys.detail(product),
		queryFn: async ({ signal }) => {
			try {
				return await unwrapSdk(
					getMap({ client, path: { product }, signal }),
					zGetMapResponse,
				);
			} catch (error) {
				if (isNotFoundError(error)) return null;
				throw error;
			}
		},
	});
}

type MapPages = InfiniteData<PageProductMap, string | undefined>;

export function mapListQueryOptions(client: Client) {
	return infiniteQueryOptions<
		PageProductMap,
		RequestError,
		MapPages,
		ReturnType<typeof mapKeys.list>,
		string | undefined
	>({
		queryKey: mapKeys.list(),
		queryFn: ({ pageParam: cursor, signal }) =>
			unwrapSdk(
				listMaps({ client, query: { cursor }, signal }),
				zListMapsResponse,
			),
		initialPageParam: undefined,
		getNextPageParam: (page) => page.next,
	});
}
