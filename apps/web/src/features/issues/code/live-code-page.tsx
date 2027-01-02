import {
	type ChangeDetails,
	type Issue,
	isOver,
	type Run,
} from "@geonosis/logic/issues";
import { type LiveCode, runCodeQueryOptions } from "@geonosis/logic/runs";
import { DiffBrowser } from "@geonosis/ui/components/diff";
import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useApiClient } from "../../../use-api-client";
import { usePreferences } from "../../preferences/embeds";
import { CodeFailure } from "./code-failure";
import { CodeHeader } from "./code-header";
import { CodeSkeleton } from "./code-skeleton";
import { LayoutControl } from "./layout-control";
import { LiveCodeFacts } from "./live-code-facts";
import { useCodeCommands } from "./use-code-commands";

interface LiveCodePageProps {
	issue: Issue;
	change: ChangeDetails;
	run: Run;
}

/** Shows what a build changed until now, while its agent works. */
export function LiveCodePage({ issue, change, run }: LiveCodePageProps) {
	const client = useApiClient();
	const { data, error, refetch } = useQuery(
		runCodeQueryOptions(client, run.id),
	);
	const layout = usePreferences((state) => state.diffLayout);
	useCodeCommands(issue.number);
	if (data) {
		const code =
			error && !data.isComplete ? { ...data, isCurrent: false } : data;
		return (
			<>
				<CodeHeader
					title={issue.title}
					facts={
						<LiveCodeFacts
							issue={issue.number}
							change={change}
							run={run}
							code={code}
						/>
					}
				>
					<LayoutControl />
				</CodeHeader>
				{code.files.length === 0 ? (
					<NoFiles run={run} code={code} />
				) : (
					<DiffBrowser
						files={code.files.map(({ file }) => file)}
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
	const title = code.isCurrent
		? isOver(run)
			? t`This run changed no file`
			: t`The agent has not changed a file yet`
		: t`No change is known`;
	return <EmptyState title={title} />;
}
