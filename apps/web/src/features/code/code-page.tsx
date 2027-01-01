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
import { DIFF_LAYOUTS } from "@geonosis/ui/components/diff";
import { SurfaceTitle } from "@geonosis/ui/components/heading";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { useStoredChoice } from "@geonosis/ui/hooks/use-stored-choice";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Skeleton } from "@geonosis/ui/skeleton";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { CommitValue } from "../../components/commit-value";
import { GitHubLink } from "./github-link";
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
	const { t } = useLingui();
	const isMobile = useIsMobile();
	const navigate = useNavigate();
	const [layout, setLayout] = useStoredChoice("diff-layout", DIFF_LAYOUTS);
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
	const parts = code.data?.parts ?? [];
	const shown = parts[part - 1] ?? parts[0];
	const question = change.data?.decisions.find(({ id }) => id === decision);
	return (
		<>
			<header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 pb-3">
				<div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
					<SurfaceTitle size="page">
						<InlineMarkdown source={shown?.difference.title ?? issue.title} />
					</SurfaceTitle>
					{shown ? (
						<MetaRow>
							{shown.difference.repo}
							<CommitValue commit={shown.difference.head} />
							<GitHubLink difference={shown.difference} />
						</MetaRow>
					) : null}
				</div>
				{isMobile ? null : (
					<SegmentedControl
						aria-label={t`Layout`}
						value={layout}
						options={[
							{ value: "unified", label: t`One column` },
							{ value: "split", label: t`Two columns` },
						]}
						onChange={setLayout}
					/>
				)}
				{question && code.data ? (
					<MergeAnswer
						key={decision}
						client={client}
						issue={issue.number}
						decision={question}
					/>
				) : null}
			</header>
			{change.data ? (
				<NewerCode decisions={change.data.decisions} shown={question} />
			) : null}
			{shown ? (
				<PartDiff key={shown.difference.head} part={shown} layout={layout}>
					<PartSteps parts={parts} current={shown} />
				</PartDiff>
			) : code.error ? (
				<QueryError
					className="m-4 w-auto"
					error={toDisplayableError(code.error)}
					onRetry={() => void code.refetch()}
				/>
			) : (
				<Skeleton className="m-4 h-40" />
			)}
		</>
	);
}
