import { goalListQueryOptions } from "@geonosis/logic/goals";
import { GoalIcon } from "@geonosis/ui/icons";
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
import { GoalList } from "../../features/goals/goal-list";
import { NewGoalButton } from "../../features/goals/new-goal-button";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/goals/")({
	staticData: {
		destination: {
			title: msg`Goals`,
			icon: GoalIcon,
			command: catalog.commands.global.goToGoals,
		},
	},
	loader: async ({ context: { client, queryClient } }) => {
		await queryClient.infiniteQuery({
			...goalListQueryOptions(client),
			staleTime: "static",
		});
	},
	component: GoalsRoute,
	pendingComponent: GoalsPending,
});

function GoalsRoute() {
	const { t } = useLingui();
	const query = useSuspenseInfiniteQuery(goalListQueryOptions(useApiClient()));
	return (
		<ListPage title={t`Goals`} actions={<NewGoalButton />}>
			<WaitingError />
			<GoalList
				goals={query.data.pages.flatMap((page) => page.items)}
				hasMore={query.hasNextPage}
			/>
			<NextPage query={query} />
		</ListPage>
	);
}

function GoalsPending() {
	return (
		<PendingPage>
			<ListGroupsSkeleton />
		</PendingPage>
	);
}
