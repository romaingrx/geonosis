import { mapListQueryOptions } from "@geonosis/logic/maps";
import { CreateIcon } from "@geonosis/ui/icons";
import { SectionsSkeleton } from "@geonosis/ui/patterns/loading";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { createFileRoute } from "@tanstack/react-router";
import { catalog } from "../commands/catalog";
import { Page } from "../components/page";
import { NewGoalForm } from "../features/goals/new-goal-form";

export const Route = createFileRoute("/goals/new")({
	staticData: {
		destination: {
			title: msg`New goal`,
			icon: CreateIcon,
			command: catalog.commands.global.newGoal,
		},
	},
	loader: async ({ context: { client, queryClient } }) => {
		await queryClient.infiniteQuery({
			...mapListQueryOptions(client),
			staleTime: "static",
		});
	},
	component: NewGoalRoute,
	pendingComponent: NewGoalPending,
});

function NewGoalRoute() {
	const { client } = Route.useRouteContext();
	const { t } = useLingui();
	return (
		<Page root="/goals/new" title={t`New goal`} width="full">
			<NewGoalForm client={client} />
		</Page>
	);
}

function NewGoalPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page root="/goals/new" title={title} width="full">
			<output className="sr-only">{title}</output>
			<SectionsSkeleton sections={4} />
		</Page>
	);
}
