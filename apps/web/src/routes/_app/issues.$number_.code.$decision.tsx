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
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { numberParams } from "../../components/number-params";
import { orNotFound } from "../../components/or-not-found";
import { Page } from "../../components/page";
import { CodePage } from "../../features/issues/code/code-page";
import { CodeSkeleton } from "../../features/issues/code/code-skeleton";
import { useApiClient } from "../../use-api-client";

const NUMBER = numberParams(issueNumberSchema);

export const Route = createFileRoute("/_app/issues/$number_/code/$decision")({
	staticData: { destination: null, section: "/issues" },
	params: {
		parse: ({ number, decision }) => {
			const parsed = decisionIdSchema.safeParse(decision);
			if (!parsed.success) throw notFound();
			return { ...NUMBER.parse({ number }), decision: parsed.data };
		},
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
	const client = useApiClient();
	const { number, decision } = Route.useParams();
	const { part = 1 } = Route.useSearch();
	const { t } = useLingui();
	const { data: issue } = useSuspenseQuery(issueQueryOptions(client, number));
	const title = inlineMarkdownText(issue.title);
	return (
		<Page
			title={t`Code of ${title}`}
			parent={
				<Link to="/issues/$number" params={{ number }}>
					#{number}
				</Link>
			}
			place={t`Code`}
			width="fill"
		>
			<CodePage issue={issue} decision={decision} part={part} />
		</Page>
	);
}

function CodePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="fill">
			<output className="sr-only">{title}</output>
			<CodeSkeleton />
		</Page>
	);
}
