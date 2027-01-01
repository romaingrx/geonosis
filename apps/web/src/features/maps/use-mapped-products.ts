import type { Client } from "@geonosis/api/client";
import { mapListQueryOptions } from "@geonosis/logic/maps";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";

/** The products that have a saved map, with what `LoadMoreButton` needs. */
export function useMappedProducts(client: Client) {
	const { data, hasNextPage, isFetchingNextPage, fetchNextPage } =
		useSuspenseInfiniteQuery(mapListQueryOptions(client));
	return {
		products: data.pages.flatMap((page) =>
			page.items.map(({ product }) => product),
		),
		more: {
			hasMore: hasNextPage,
			loading: isFetchingNextPage,
			onLoadMore: () => void fetchNextPage(),
		},
	};
}
