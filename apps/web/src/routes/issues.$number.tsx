import { isNotFoundError } from "@geonosis/logic/errors";
import {
	issueChangeQueryOptions,
	issueHistoryQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Page } from "../components/page";
import { IssuePage } from "../features/issues/issue-page";

export const Route = createFileRoute("/issues/$number")({
	staticData: { destination: null },
	params: {
		parse: ({ number }) => {
			const parsed = issueNumberSchema.safeParse(number);
			if (!parsed.success) throw notFound();
			return { number: parsed.data };
		},
		stringify: ({ number }) => ({ number: String(number) }),
	},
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
	const { client } = Route.useRouteContext();
	const { number } = Route.useParams();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	return (
		<Page title={issue.title} place={`#${issue.number}`} width="full">
			<IssuePage client={client} issue={issue} />
		</Page>
	);
}

function IssuePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="full">
			<output className="sr-only">{title}</output>
			<div className="flex flex-col gap-1">
				<Skeleton className="h-7 w-80 max-w-full" />
				<Skeleton className="h-5 w-10" />
			</div>
		</Page>
	);
}
