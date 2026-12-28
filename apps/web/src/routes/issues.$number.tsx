import { isNotFoundError } from "@geonosis/logic/errors";
import { issueNumberSchema, issueQueryOptions } from "@geonosis/logic/issues";
import { DetailPageSkeleton } from "@geonosis/ui/patterns/loading";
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
		<Page>
			<IssueDetail issue={issue} />
		</Page>
	);
}

function IssuePending() {
	return (
		<Page>
			<DetailPageSkeleton />
		</Page>
	);
}
