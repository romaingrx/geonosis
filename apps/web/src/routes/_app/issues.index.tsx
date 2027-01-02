import { issueListQueryOptions } from "@geonosis/logic/issues";
import { BulletListIcon } from "@geonosis/ui/icons";
import { ListGroupsSkeleton } from "@geonosis/ui/patterns/loading";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { Page } from "../../components/page";
import { IssueList } from "../../features/issues/issue-list";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/")({
	staticData: {
		destination: {
			title: msg`Issues`,
			icon: BulletListIcon,
			command: catalog.commands.global.goToIssues,
		},
	},
	loader: async ({ context: { client, queryClient } }) => {
		await queryClient.infiniteQuery({
			...issueListQueryOptions(client),
			staleTime: "static",
		});
	},
	component: IssuesRoute,
	pendingComponent: IssuesPending,
});

function IssuesRoute() {
	const client = useApiClient();
	const { t } = useLingui();
	const {
		data,
		hasNextPage,
		isFetchingNextPage,
		isFetchNextPageError,
		error,
		fetchNextPage,
	} = useSuspenseInfiniteQuery(issueListQueryOptions(client));
	return (
		<Page title={t`Issues`} width="full">
			<IssueList
				issues={data.pages.flatMap((page) => page.items)}
				hasMore={hasNextPage}
				loadingMore={isFetchingNextPage}
				// The error stays while the page loads again.
				loadMoreError={
					isFetchNextPageError && !isFetchingNextPage ? error : null
				}
				onLoadMore={() => void fetchNextPage()}
			/>
		</Page>
	);
}

function IssuesPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<ListGroupsSkeleton />
		</Page>
	);
}
