import { openDecisionsQueryOptions } from "@geonosis/logic/issues";
import { TaskListIcon } from "@geonosis/ui/icons";
import { PropertyListSkeleton } from "@geonosis/ui/patterns/loading";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { Page } from "../../components/page";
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
		<Page title={t`Waiting for you`} width="full">
			<WaitingList decisions={data.items} />
		</Page>
	);
}

function WaitingPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<PropertyListSkeleton />
		</Page>
	);
}
