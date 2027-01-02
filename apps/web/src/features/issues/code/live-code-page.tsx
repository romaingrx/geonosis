import {
	type ChangeDetails,
	type Issue,
	isOver,
	type Run,
} from "@geonosis/logic/issues";
import { type LiveCode, runCodeQueryOptions } from "@geonosis/logic/runs";
import { DiffBrowser } from "@geonosis/ui/components/diff";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";
import { usePreferences } from "../../preferences/embeds";
import { CodeFailure } from "./code-failure";
import { CodeHeader } from "./code-header";
import { CodeSkeleton } from "./code-skeleton";
import { LayoutControl } from "./layout-control";
import { LiveCodeNotices } from "./live-code-notices";
import { useCodeCommands } from "./use-code-commands";

interface LiveCodePageProps {
	issue: Issue;
	change: ChangeDetails;
	run: Run;
}

/** Shows what a build changed until now, while its agent works. */
export function LiveCodePage({ issue, change, run }: LiveCodePageProps) {
	const client = useApiClient();
	const { t } = useLingui();
	const { data, error, refetch } = useQuery(
		runCodeQueryOptions(client, run.id),
	);
	const layout = usePreferences((state) => state.diffLayout);
	useCodeCommands(issue.number);
	if (data) {
		return (
			<>
				<CodeHeader
					title={issue.title}
					facts={
						<MetaRow>
							{data.files[0]?.repo}
							{isOver(run) ? t`The run has ended` : t`The agent is at work`}
						</MetaRow>
					}
				>
					<LayoutControl />
				</CodeHeader>
				<LiveCodeNotices
					issue={issue.number}
					change={change}
					run={run}
					code={data}
				/>
				{data.files.length === 0 ? (
					<NoFiles run={run} code={data} />
				) : (
					<DiffBrowser
						files={data.files.map(({ file }) => file)}
						isWhole
						layout={layout}
					/>
				)}
			</>
		);
	}
	if (error) {
		return (
			<CodeFailure issue={issue} error={error} onRetry={() => void refetch()} />
		);
	}
	return <CodeSkeleton />;
}

function NoFiles({ run, code }: { run: Run; code: LiveCode }) {
	const { t } = useLingui();
	const title = isOver(run)
		? code.isCurrent
			? t`This run changed no file`
			: t`There is no code of this run`
		: code.isCurrent
			? t`The agent has not changed a file yet`
			: t`Nothing has arrived from the agent yet`;
	return <EmptyState title={title} />;
}
