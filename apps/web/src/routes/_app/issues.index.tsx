import { issueListQueryOptions } from "@geonosis/logic/issues";
import { BulletListIcon } from "@geonosis/ui/icons";
import { ListGroupsSkeleton } from "@geonosis/ui/patterns/loading";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { ListPage } from "../../components/list-page";
import { NextPage } from "../../components/next-page";
import { PendingPage } from "../../components/pending-page";
import { WaitingError } from "../../components/waiting-error";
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
	const query = useSuspenseInfiniteQuery(issueListQueryOptions(client));
	return (
		<ListPage title={t`Issues`}>
			<WaitingError />
			<IssueList
				issues={query.data.pages.flatMap((page) => page.items)}
				hasMore={query.hasNextPage}
			/>
			<NextPage query={query} />
		</ListPage>
	);
}

function IssuesPending() {
	return (
		<PendingPage>
			<ListGroupsSkeleton />
		</PendingPage>
	);
}
