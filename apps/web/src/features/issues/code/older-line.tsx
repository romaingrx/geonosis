import {
	commitOfLine,
	issueKeys,
	lineOriginsQueryOptions,
	type OriginCommit,
} from "@geonosis/logic/issues";
import { visible } from "@geonosis/ui/components/diff";
import { Time } from "@geonosis/ui/components/timezone";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { Skeleton } from "@geonosis/ui/skeleton";
import { NoValue } from "@geonosis/ui/value";
import { Trans } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadErrorDisplay } from "../../../components/load-error-display";
import { useApiClient } from "../../../use-api-client";
import { LineStory } from "./line-story";
import { BuildFact, CommitFact, GoalFact, IssueName } from "./origin-facts";
import type { ShownPart } from "./shown-part";

interface OlderLineProps {
	issue: number;
	part: ShownPart;
	path: string;
	/** Its number before the change. */
	line: number;
}

/** Where a line came from that was there before the change. */
export function OlderLine({ issue, part, path, line }: OlderLineProps) {
	const client = useApiClient();
	const { base, repo } = part.difference;
	const { data, error, refetch } = useQuery(
		lineOriginsQueryOptions(client, issue, {
			decision: part.decision,
			part: part.number,
			base,
			path,
		}),
	);
	if (error) {
		return (
			<QueryError
				error={loadErrorDisplay(error)}
				onRetry={() => void refetch()}
			/>
		);
	}
	if (!data) return <Skeleton className="h-11 max-w-96" />;
	if (data.base !== base) {
		return <NewerMain issue={issue} decision={part.decision} />;
	}
	const commit = commitOfLine(data, line);
	return commit ? (
		<CommitStory repo={repo} commit={commit} />
	) : (
		<Trans>GitHub does not say where this line came from.</Trans>
	);
}

/** The numbers of the lines on the page do not fit any more. */
function NewerMain({
	issue,
	decision,
}: {
	issue: number;
	decision: ShownPart["decision"];
}) {
	const queryClient = useQueryClient();
	return (
		<p>
			<Trans>The change landed on newer code.</Trans>{" "}
			<button
				type="button"
				className="touch-hit-area relative underline"
				onClick={() =>
					void queryClient.invalidateQueries({
						queryKey: issueKeys.code(issue, decision),
					})
				}
			>
				<Trans>Show it</Trans>
			</button>
		</p>
	);
}

function CommitStory({ repo, commit }: { repo: string; commit: OriginCommit }) {
	const { origin } = commit;
	const source = <CommitFact repo={repo} commit={commit.commit} />;
	switch (origin.kind) {
		case "this_change":
			return (
				<LineStory title={<Trans>From an earlier part of this change</Trans>}>
					{source}
				</LineStory>
			);
		case "landed":
			return (
				<LineStory title={<IssueName issue={origin.issue} />}>
					<GoalFact goal={origin.issue.goal} />
					<BuildFact issue={origin.issue.number} build={origin.build} />
					{origin.approvals.map(({ person, at }) => (
						<span key={person}>
							<Trans>
								{person} approved it, <Time date={at} format="compact" />
							</Trans>
						</span>
					))}
					{source}
				</LineStory>
			);
		case "reverted":
			return (
				<LineStory
					title={
						<Trans>
							Came back when <IssueName issue={origin.issue} /> was taken out
						</Trans>
					}
				>
					<GoalFact goal={origin.issue.goal} />
					{source}
				</LineStory>
			);
		case "commit":
			return (
				<LineStory
					title={commit.subject ? visible(commit.subject) : <NoValue />}
				>
					{commit.author && <Trans>By {visible(commit.author)}</Trans>}
					{commit.at && <Time date={commit.at} format="compact" />}
					{source}
				</LineStory>
			);
	}
}
