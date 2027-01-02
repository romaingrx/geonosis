import { openDecisionsQueryOptions } from "@geonosis/logic/issues";
import { TaskListIcon } from "@geonosis/ui/icons";
import { PropertyListSkeleton } from "@geonosis/ui/patterns/loading";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { ListPage } from "../../components/list-page";
import { PendingPage } from "../../components/pending-page";
import { WaitingCount } from "../../features/waiting/waiting-count";
import { WaitingList } from "../../features/waiting/waiting-list";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/waiting")({
	staticData: {
		destination: {
			title: msg`Waiting for you`,
			icon: TaskListIcon,
			command: catalog.commands.global.goToWaiting,
			badge: WaitingCount,
		},
	},
	loader: async ({ context: { client, queryClient } }) => {
		await queryClient.query({
			...openDecisionsQueryOptions(client),
			staleTime: "static",
		});
	},
	component: WaitingRoute,
	pendingComponent: WaitingPending,
});

function WaitingRoute() {
	const client = useApiClient();
	const { t } = useLingui();
	const { data } = useSuspenseQuery(openDecisionsQueryOptions(client));
	return (
		<ListPage title={t`Waiting for you`}>
			<WaitingList decisions={data.items} />
		</ListPage>
	);
}

function WaitingPending() {
	return (
		<PendingPage>
			<PropertyListSkeleton />
		</PendingPage>
	);
}
