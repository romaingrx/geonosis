import { isNotFoundError } from "@geonosis/logic/errors";
import {
	issueChangeQueryOptions,
	issueHistoryQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
	issueSearchSchema,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { DetailPageSkeleton } from "@geonosis/ui/patterns/loading";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { numberParams } from "../../components/number-params";
import { Page } from "../../components/page";
import { RunConversation } from "../../features/issues/conversation/run-conversation";
import { IssuePage } from "../../features/issues/issue-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/$number")({
	staticData: { destination: null, section: "/issues" },
	params: numberParams({ number: issueNumberSchema }),
	validateSearch: issueSearchSchema,
	loader: async ({ context: { client, queryClient }, params }) => {
		// Their sections wait for them, and show their failures.
		queryClient
			.query(issueChangeQueryOptions(client, params.number))
			.catch(noop);
		queryClient
			.infiniteQuery(issueHistoryQueryOptions(client, params.number))
			.catch(noop);
		try {
			await queryClient.query({
				...issueQueryOptions(client, params.number),
				staleTime: "static",
			});
		} catch (error) {
			if (isNotFoundError(error)) throw notFound();
			throw error;
		}
	},
	component: IssueRoute,
	pendingComponent: IssuePending,
});

function IssueRoute() {
	const client = useApiClient();
	const { number } = Route.useParams();
	const { run } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const closeRun = () =>
		void navigate({ search: {}, replace: true, resetScroll: false });
	return (
		<Page
			title={inlineMarkdownText(issue.title)}
			place={`#${issue.number}`}
			width="full"
			aside={
				<RunConversation
					key={issue.number}
					issue={issue.number}
					open={run}
					onClose={closeRun}
				/>
			}
		>
			<IssuePage
				key={issue.number}
				issue={issue}
				onBack={
					run === undefined ? () => void navigate({ to: "/issues" }) : closeRun
				}
			/>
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
