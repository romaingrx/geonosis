import {
	comparisonSearchSchema,
	loadVersions,
	versionNumberSchema,
} from "@geonosis/logic/documents";
import { goalQueryOptions } from "@geonosis/logic/goals";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { pageParams } from "../../components/page-params";
import { VERSION_PROBLEMS } from "../../features/documents/embeds";
import { GoalVersionWindow } from "../../features/goals/goal-version-window";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/goals/$number/versions/$version")({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({ version: versionNumberSchema }),
	validateSearch: comparisonSearchSchema,
	loaderDeps: ({ search: { since } }) => ({ since }),
	loader: async ({ context: { client, queryClient }, params, deps }) =>
		orNotFound(async () => {
			const { document } = await queryClient.query({
				...goalQueryOptions(client, params.number),
				staleTime: "static",
			});
			return loadVersions(client, queryClient, {
				document,
				kind: "goal",
				number: params.version,
				since: deps.since,
			});
		}),
	component: GoalVersionRoute,
	// The goal stays on the page until the window can open.
	pendingComponent: () => null,
	...VERSION_PROBLEMS,
});

function GoalVersionRoute() {
	const { number } = Route.useParams();
	const { version, before } = Route.useLoaderData();
	const { data: goal } = useSuspenseQuery(
		goalQueryOptions(useApiClient(), number),
	);
	return <GoalVersionWindow goal={goal} version={version} before={before} />;
}
