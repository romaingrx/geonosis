import type { Client } from "@geonosis/api/client";
import { toDisplayableError } from "@geonosis/logic/errors";
import {
	type Issue,
	issueChangeQueryOptions,
	issueCodeQueryOptions,
} from "@geonosis/logic/issues";
import {
	useActivateScope,
	useRegisterCommands,
	commandSpec,
} from "@geonosis/ui/commands";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { UnsentDrafts } from "../issues/change/unsent-drafts";
import { CodeSkeleton } from "./code-skeleton";
import { CodeTitle } from "./code-title";
import { LayoutControl } from "./layout-control";
import { MergeAnswer } from "./merge-answer";
import { NewerCode } from "./newer-code";
import { PartDiff } from "./part-diff";
import { PartSteps } from "./part-steps";

const SCOPE = catalog.scope("issues.code", {
	namespace: "issues.code",
	context: "issueCode",
});

interface CodePageProps {
	client: Client;
	issue: Issue;
	/** The question about the merge of this code. */
	decision: string;
	/** The number of the part to show, from 1. */
	part: number;
}

/** Reads what a merge changes, and answers it there. */
export function CodePage({ client, issue, decision, part }: CodePageProps) {
	const isMobile = useIsMobile();
	const navigate = useNavigate();
	const code = useQuery(issueCodeQueryOptions(client, issue.number, decision));
	const change = useQuery(issueChangeQueryOptions(client, issue.number));
	useActivateScope(SCOPE);
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, catalog.commands.issueCode.backToIssue, {
			run: () =>
				void navigate({
					to: "/issues/$number",
					params: { number: issue.number },
				}),
		}),
	]);
	const failed = [code, change].find((query) => query.isLoadingError);
	const parts = code.data?.parts ?? [];
	const shown = parts[part - 1] ?? parts[0];
	const decisions = code.data && change.data?.decisions;
	const answer = decisions ? (
		<MergeAnswer
			key={decision}
			client={client}
			issue={issue.number}
			decisions={decisions}
			shown={decision}
		/>
	) : null;
	if (code.isPending) return <CodeSkeleton />;
	return (
		<>
			<header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 md:px-6">
				<CodeTitle issue={issue.title} part={shown?.difference} />
				{isMobile ? null : (
					<>
						<LayoutControl />
						{answer}
					</>
				)}
			</header>
			{decisions ? (
				<>
					<NewerCode
						decisions={decisions}
						shown={decision}
						code={parts.map(({ difference }) => difference)}
					/>
					<UnsentDrafts
						issue={issue.number}
						decisions={decisions}
						className="border-b px-4 py-3 md:px-6"
					/>
				</>
			) : null}
			{failed?.error ? (
				<QueryError
					className="m-4 w-auto"
					error={toDisplayableError(failed.error)}
					onRetry={() => void failed.refetch()}
				/>
			) : null}
			{shown ? (
				<PartDiff key={shown.difference.head} part={shown}>
					<PartSteps parts={parts} current={shown} />
				</PartDiff>
			) : null}
			{isMobile ? (
				<div className="border-t px-4 py-3 empty:hidden">{answer}</div>
			) : null}
		</>
	);
}
