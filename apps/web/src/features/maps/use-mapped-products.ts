import { mapListQueryOptions } from "@geonosis/logic/maps";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { useApiClient } from "../../use-api-client";

/** The products that have a saved map, with the query for a `NextPage`. */
export function useMappedProducts() {
	const query = useSuspenseInfiniteQuery(mapListQueryOptions(useApiClient()));
	const products = query.data.pages.flatMap((page) =>
		page.items.map(({ product }) => product),
	);
	return { products, query };
}
