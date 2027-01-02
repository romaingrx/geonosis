import {
	restoreSearchSchema,
	versionOf,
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
import { GoalPage } from "../../features/goals/goal-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/goals/$number")({
	staticData: { destination: null, section: "/issues" },
	params: numberParams({ number: goalNumberSchema }),
	validateSearch: restoreSearchSchema,
	loaderDeps: ({ search: { restore } }) => ({ restore }),
	loader: async ({ context: { client, queryClient }, params, deps }) => {
		try {
			const { document } = await queryClient.query({
				...goalQueryOptions(client, params.number),
				staleTime: "static",
			});
			const [, restored] = await Promise.all([
				queryClient.query({
					...versionsQueryOptions(client, document),
					staleTime: "static",
				}),
				deps.restore === undefined
					? undefined
					: queryClient.query(
							versionQueryOptions(client, document, deps.restore),
						),
			]);
			return restored && versionOf(restored, "goal");
		} catch (error) {
			if (isNotFoundError(error)) throw notFound();
			throw error;
		}
	},
	component: GoalRoute,
	pendingComponent: GoalPending,
});

function GoalRoute() {
	const client = useApiClient();
	const { number } = Route.useParams();
	const restored = Route.useLoaderData();
	const { t } = useLingui();
	const { data: goal } = useSuspenseQuery(goalQueryOptions(client, number));
	return (
		<Page
			title={inlineMarkdownText(goal.text.outcome)}
			place={t`Goal ${goal.number}`}
			width="full"
		>
			<GoalPage
				key={`${number} ${restored?.info.number ?? ""}`}
				goal={goal}
				restored={restored?.content.content}
			/>
		</Page>
	);
}

function GoalPending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<DetailPageSkeleton />
		</Page>
	);
}
