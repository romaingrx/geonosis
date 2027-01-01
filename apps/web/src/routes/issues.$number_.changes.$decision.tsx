import {
	codeSearchSchema,
	issueChangeQueryOptions,
	issueCodeQueryOptions,
	issueNumberSchema,
	issueQueryOptions,
} from "@geonosis/logic/issues";
import { inlineMarkdownText } from "@geonosis/ui/components/markdown";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { noop, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { numberParams } from "../components/number-params";
import { orNotFound } from "../components/or-not-found";
import { Page } from "../components/page";
import { CodePage } from "../features/code/code-page";

const NUMBER = numberParams(issueNumberSchema);

export const Route = createFileRoute("/issues/$number_/changes/$decision")({
	staticData: { destination: null },
	params: {
		parse: ({ number, decision }) => ({
			...NUMBER.parse({ number }),
			decision,
		}),
		stringify: ({ number, decision }) => ({
			...NUMBER.stringify({ number }),
			decision,
		}),
	},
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
		await orNotFound(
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
	const { client } = Route.useRouteContext();
	const { number, decision } = Route.useParams();
	const { part = 1 } = Route.useSearch();
	const { t } = useLingui();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const title = inlineMarkdownText(issue.title);
	return (
		<Page
			root="/issues"
			title={t`Code of ${title}`}
			parent={
				<Link to="/issues/$number" params={{ number }}>
					#{number}
				</Link>
			}
			place={t`Code`}
			width="fill"
		>
			<CodePage client={client} issue={issue} decision={decision} part={part} />
		</Page>
	);
}

function CodePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page root="/issues" title={title} width="fill">
			<output className="sr-only">{title}</output>
			<Skeleton className="m-4 h-40" />
		</Page>
	);
}
