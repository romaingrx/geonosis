import {
	issueChangeQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { runCodeQueryOptions, runIdSchema } from "@geonosis/logic/runs";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { Page } from "../../components/page";
import { pageParams } from "../../components/page-params";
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
		await orNotFound(() =>
			Promise.all([
				queryClient.query({
					...issueQueryOptions(client, number),
					staleTime: "static",
				}),
				queryClient.query(issueChangeQueryOptions(client, number)),
			]),
		);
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
	if (run === undefined) throw notFound();
	const title = inlineMarkdownText(issue.title);
	return (
		<Page
			title={t`Live code of ${title}`}
			parent={
				<Link to="/issues/$number" params={{ number }}>
					#{number}
				</Link>
			}
			place={t`Code`}
			width="fill"
		>
			<LiveCodePage key={id} issue={issue} change={change} run={run} />
		</Page>
	);
}
