import { mapListQueryOptions } from "@geonosis/logic/maps";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";

/** The products that have a saved map, with what `LoadMoreButton` needs. */
export function useMappedProducts() {
	const client = useApiClient();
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
