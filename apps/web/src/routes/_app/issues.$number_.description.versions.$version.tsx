import {
	comparisonSearchSchema,
	loadVersions,
	versionNumberSchema,
} from "@geonosis/logic/documents";
import {
	issueChangeQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { DetailPageSkeleton } from "@geonosis/ui/patterns/loading";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { Page } from "../../components/page";
import { pageParams } from "../../components/page-params";
import { DescriptionVersionPage } from "../../features/issues/description/description-version-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute(
	"/_app/issues/$number_/description/versions/$version",
)({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({
		number: issueNumberSchema,
		version: versionNumberSchema,
	}),
	validateSearch: comparisonSearchSchema,
	loaderDeps: ({ search: { since } }) => ({ since }),
	loader: async ({ context: { client, queryClient }, params, deps }) =>
		orNotFound(async () => {
			const [{ description }] = await Promise.all([
				queryClient.query({
					...issueChangeQueryOptions(client, params.number),
					staleTime: "static",
				}),
				queryClient.query({
					...issueQueryOptions(client, params.number),
					staleTime: "static",
				}),
			]);
			return loadVersions(client, queryClient, {
				document: description.document,
				kind: "description",
				number: params.version,
				since: deps.since,
			});
		}),
	component: DescriptionVersionRoute,
	pendingComponent: DescriptionVersionPending,
});

function DescriptionVersionRoute() {
	const client = useApiClient();
	const { number } = Route.useParams();
	const { version, other } = Route.useLoaderData();
	const { t } = useLingui();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const { data: change } = useSuspenseQuery(
		issueChangeQueryOptions(client, number),
	);
	return (
		<Page
			title={inlineMarkdownText(issue.title)}
			place={t`#${number}, version ${version.info.number} of the description`}
			width="full"
		>
			<DescriptionVersionPage
				issue={issue}
				description={change.description}
				version={version}
				other={other}
			/>
		</Page>
	);
}

function DescriptionVersionPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<DetailPageSkeleton />
		</Page>
	);
}
