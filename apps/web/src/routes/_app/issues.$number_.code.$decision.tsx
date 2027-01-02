import {
	codeSearchSchema,
	decisionIdSchema,
	issueChangeQueryOptions,
	issueCodeQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { pageParams } from "../../components/page-params";
import { CodeFrame } from "../../features/issues/code/code-frame";
import { CodePage } from "../../features/issues/code/code-page";
import { CodePending } from "../../features/issues/code/code-pending";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/$number_/code/$decision")({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({ number: issueNumberSchema, decision: decisionIdSchema }),
	validateSearch: codeSearchSchema,
	loader: async ({
		context: { client, queryClient },
		params: { number, decision },
	}) => {
		// The page waits for them, and shows their failures.
		queryClient
			.query(issueCodeQueryOptions(client, number, decision))
			.catch(noop);
		queryClient.query(issueChangeQueryOptions(client, number)).catch(noop);
		await orNotFound(() =>
			queryClient.query({
				...issueQueryOptions(client, number),
				staleTime: "static",
			}),
		);
	},
	component: CodeRoute,
	pendingComponent: CodePending,
});

function CodeRoute() {
	const client = useApiClient();
	const { number, decision } = Route.useParams();
	const { part = 1 } = Route.useSearch();
	const { t } = useLingui();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const title = inlineMarkdownText(issue.title);
	return (
		<CodeFrame title={t`Code of ${title}`} issue={number}>
			<CodePage issue={issue} decision={decision} part={part} />
		</CodeFrame>
	);
}
