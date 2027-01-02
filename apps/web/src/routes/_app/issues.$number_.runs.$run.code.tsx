import {
	issueChangeQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { runCodeQueryOptions, runIdSchema } from "@geonosis/logic/runs";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { pageParams } from "../../components/page-params";
import { CodeFrame } from "../../features/issues/code/code-frame";
import { CodePending } from "../../features/issues/code/code-pending";
import { LiveCodePage } from "../../features/issues/code/live-code-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/$number_/runs/$run/code")({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({ number: issueNumberSchema, run: runIdSchema }),
	loader: async ({
		context: { client, queryClient },
		params: { number, run },
	}) => {
		// The page waits for it, and shows its failure.
		queryClient.query(runCodeQueryOptions(client, run)).catch(noop);
		const [change] = await orNotFound(() =>
			Promise.all([
				queryClient.query(issueChangeQueryOptions(client, number)),
				queryClient.query({
					...issueQueryOptions(client, number),
					staleTime: "static",
				}),
			]),
		);
		if (!change.runs.some(({ id }) => id === run)) throw notFound();
	},
	component: LiveCodeRoute,
	pendingComponent: CodePending,
});

function LiveCodeRoute() {
	const client = useApiClient();
	const { number, run: id } = Route.useParams();
	const { t } = useLingui();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const { data: change } = useSuspenseQuery(
		issueChangeQueryOptions(client, number),
	);
	const run = change.runs.find((one) => one.id === id);
	if (run === undefined) return null;
	const title = inlineMarkdownText(issue.title);
	return (
		<CodeFrame title={t`Live code of ${title}`} issue={number}>
			<LiveCodePage key={id} issue={issue} change={change} run={run} />
		</CodeFrame>
	);
}
