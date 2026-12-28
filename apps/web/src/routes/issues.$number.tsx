import { isNotFoundError } from "@geonosis/logic/errors";
import { issueNumberSchema, issueQueryOptions } from "@geonosis/logic/issues";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { LoadError } from "../components/load-error";
import { Page } from "../components/page";
import { IssueDetail } from "../features/issues/issue-detail";

export const Route = createFileRoute("/issues/$number")({
	params: {
		parse: ({ number }) => {
			const parsed = issueNumberSchema.safeParse(number);
			if (!parsed.success) throw notFound();
			return { number: parsed.data };
		},
		stringify: ({ number }) => ({ number: String(number) }),
	},
	loader: async ({ context: { client, queryClient }, params }) => {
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
	errorComponent: LoadError,
});

function IssueRoute() {
	const { client } = Route.useRouteContext();
	const { number } = Route.useParams();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	return (
		<Page title={issue.title}>
			<IssueDetail issue={issue} />
		</Page>
	);
}

function IssuePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title}>
			<output className="sr-only">{title}</output>
			<div className="flex flex-col gap-1">
				<Skeleton className="h-7 w-80 max-w-full" />
				<Skeleton className="h-5 w-10" />
			</div>
		</Page>
	);
}
