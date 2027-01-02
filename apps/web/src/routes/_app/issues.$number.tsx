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
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { orNotFound } from "../../components/or-not-found";
import { Page } from "../../components/page";
import { pageParams } from "../../components/page-params";
import { RunConversation } from "../../features/issues/conversation/run-conversation";
import { IssueActions } from "../../features/issues/issue-actions";
import { IssuePage } from "../../features/issues/issue-page";
import { useApiClient } from "../../use-api-client";

export const Route = createFileRoute("/_app/issues/$number")({
	staticData: { destination: null, section: "/issues" },
	validateSearch: issueSearchSchema,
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
	const { run } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const closeRun = () =>
		void navigate({ search: {}, replace: true, resetScroll: false });
	return (
		<Page
			title={inlineMarkdownText(issue.title)}
			record={`#${issue.number}`}
			width="full"
			actions={<IssueActions />}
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
			<Outlet />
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
