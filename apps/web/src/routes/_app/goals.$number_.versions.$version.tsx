import {
	comparisonSearchSchema,
	versionNumberSchema,
	versionQueryOptions,
	versionsQueryOptions,
} from "@geonosis/logic/documents";
import { isNotFoundError } from "@geonosis/logic/errors";
import { goalNumberSchema, goalQueryOptions } from "@geonosis/logic/goals";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { DetailPageSkeleton } from "@geonosis/ui/patterns/loading";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { numberParams } from "../../components/number-params";
import { Page } from "../../components/page";
import { GoalVersionPage } from "../../features/goals/goal-version-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/goals/$number_/versions/$version")({
	staticData: { destination: null, section: "/issues" },
	params: numberParams({
		number: goalNumberSchema,
		version: versionNumberSchema,
	}),
	validateSearch: comparisonSearchSchema,
	loaderDeps: ({ search: { since } }) => ({ since }),
	loader: async ({ context: { client, queryClient }, params, deps }) => {
		try {
			const { document } = await queryClient.query({
				...goalQueryOptions(client, params.number),
				staleTime: "static",
			});
			const read = (number: number) =>
				queryClient.query(versionQueryOptions(client, document, number));
			const [version, other] = await Promise.all([
				read(params.version),
				deps.since === undefined ? undefined : read(deps.since),
				queryClient.query({
					...versionsQueryOptions(client, document),
					staleTime: "static",
				}),
			]);
			return { version, other };
		} catch (error) {
			if (isNotFoundError(error)) throw notFound();
			throw error;
		}
	},
	component: GoalVersionRoute,
	pendingComponent: GoalVersionPending,
});

function GoalVersionRoute() {
	const client = useApiClient();
	const { number } = Route.useParams();
	const { version, other } = Route.useLoaderData();
	const { t } = useLingui();
	const { data: goal } = useSuspenseQuery(goalQueryOptions(client, number));
	return (
		<Page
			title={inlineMarkdownText(version.content.content.outcome)}
			place={t`Goal ${number}, version ${version.info.number}`}
			width="full"
		>
			<GoalVersionPage goal={goal} version={version} other={other} />
		</Page>
	);
}

function GoalVersionPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<DetailPageSkeleton />
		</Page>
	);
}
