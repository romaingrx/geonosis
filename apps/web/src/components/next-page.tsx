import { type RequestError, toDisplayableError } from "@geonosis/logic/errors";
import { LoadMoreButton } from "@geonosis/ui/components/load-more";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import type { InfiniteQueryObserverResult } from "@tanstack/react-query";

interface NextPageProps {
	query: Pick<
		InfiniteQueryObserverResult<unknown, RequestError>,
		"error" | "hasNextPage" | "isFetchNextPageError" | "isFetchingNextPage"
	> & { fetchNextPage: () => Promise<unknown> };
	onLoad?: () => void;
	className?: string;
}

/** Under a list that comes in pages. It loads the next one, and says when that failed. */
export function NextPage({ query, onLoad, className }: NextPageProps) {
	const { error, isFetchingNextPage } = query;
	const load = () => {
		onLoad?.();
		void query.fetchNextPage();
	};
	// The error stays while the page loads again.
	return query.isFetchNextPageError && !isFetchingNextPage && error ? (
		<QueryError
			error={toDisplayableError(error)}
			onRetry={load}
			className={className}
		/>
	) : (
		<LoadMoreButton
			hasMore={query.hasNextPage}
			loading={isFetchingNextPage}
			onLoadMore={load}
			className={className}
		/>
	);
}
