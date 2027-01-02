import {
	comparisonSearchSchema,
	loadVersions,
	versionNumberSchema,
} from "@geonosis/logic/documents";
import { issueChangeQueryOptions } from "@geonosis/logic/issues";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { pageParams } from "../../components/page-params";
import { VERSION_PROBLEMS } from "../../features/documents/embeds";
import { DescriptionVersionWindow } from "../../features/issues/description/description-version-window";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute(
	"/_app/issues/$number/description/versions/$version",
)({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({ version: versionNumberSchema }),
	validateSearch: comparisonSearchSchema,
	loaderDeps: ({ search: { since } }) => ({ since }),
	loader: async ({ context: { client, queryClient }, params, deps }) =>
		orNotFound(async () => {
			const { description } = await queryClient.query({
				...issueChangeQueryOptions(client, params.number),
				staleTime: "static",
			});
			return loadVersions(client, queryClient, {
				document: description.document,
				kind: "description",
				number: params.version,
				since: deps.since,
			});
		}),
	component: DescriptionVersionRoute,
	// The issue stays on the page until the window can open.
	pendingComponent: () => null,
	...VERSION_PROBLEMS,
});

function DescriptionVersionRoute() {
	const { number } = Route.useParams();
	const { version, before } = Route.useLoaderData();
	const { data: change } = useSuspenseQuery(
		issueChangeQueryOptions(useApiClient(), number),
	);
	return (
		<DescriptionVersionWindow
			issue={number}
			description={change.description}
			version={version}
			before={before}
		/>
	);
}
