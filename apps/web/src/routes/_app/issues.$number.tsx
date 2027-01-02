import {
	issueChangeQueryOptions,
	issueHistoryQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { DetailPageSkeleton } from "@geonosis/ui/patterns/loading";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { Page } from "../../components/page";
import { pageParams } from "../../components/page-params";
import { IssuePage } from "../../features/issues/issue-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/$number")({
	staticData: { destination: null, section: "/issues" },
	params: pageParams({ number: issueNumberSchema }),
	loader: async ({ context: { client, queryClient }, params }) => {
		// Their sections wait for them, and show their failures.
		queryClient
			.query(issueChangeQueryOptions(client, params.number))
			.catch(noop);
		queryClient
			.infiniteQuery(issueHistoryQueryOptions(client, params.number))
			.catch(noop);
		await orNotFound(() =>
			queryClient.query({
				...issueQueryOptions(client, params.number),
				staleTime: "static",
			}),
		);
	},
	component: IssueRoute,
	pendingComponent: IssuePending,
});

function IssueRoute() {
	const client = useApiClient();
	const { number } = Route.useParams();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	return (
		<Page
			title={inlineMarkdownText(issue.title)}
			place={`#${issue.number}`}
			width="full"
		>
			<IssuePage key={issue.number} issue={issue} />
		</Page>
	);
}

function IssuePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<DetailPageSkeleton facts />
		</Page>
	);
}
