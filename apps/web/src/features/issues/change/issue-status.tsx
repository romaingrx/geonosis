import {
	type ChangeDetails,
	isAtWork,
	type Issue,
	issueStates,
	type Run,
	workNow,
} from "@geonosis/logic/issues";
import { StatusDot, StatusGlyph } from "@geonosis/ui/components/status";
import { Time } from "@geonosis/ui/components/timezone";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { Skeleton } from "@geonosis/ui/skeleton";
import { Trans, useLingui } from "@lingui/react/macro";
import { LiveCodeLink } from "../code/live-code-link";
import { ISSUE_STATES } from "../issue-state";
import { JOBS } from "../run-labels";

interface IssueStatusProps {
	issue: Issue;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
	isLoading: boolean;
}

/** Where the issue stands, and what it waits for. */
export function IssueStatus({ issue, change, isLoading }: IssueStatusProps) {
	const { t, i18n } = useLingui();
	const { label, stage } = ISSUE_STATES[issue.state];
	const isClosed = issue.state === "closed";
	const step = issueStates.indexOf(issue.state) + 1;
	const total = issueStates.length;
	return (
		<PropertyGroup title={t`Status`}>
			<PropertyRow
				icon={<StatusGlyph stage={stage} progress={step / total} decorative />}
				end={isClosed ? null : t`Step ${step} of ${total}`}
			>
				{i18n._(label)}
			</PropertyRow>
			{change ? (
				<WorkRows issue={issue} change={change} />
			) : isLoading ? (
				<PropertyRow>
					<Skeleton className="h-4 w-32" />
				</PropertyRow>
			) : null}
		</PropertyGroup>
	);
}

interface WorkRowsProps {
	issue: Issue;
	change: ChangeDetails;
}

function WorkRows({ issue, change: { decisions, runs } }: WorkRowsProps) {
	const { t } = useLingui();
	const { isAsked, run } = workNow(decisions, runs);
	return (
		<>
			{isAsked ? (
				<PropertyRow icon={<StatusDot tone="accent" decorative />}>
					{t`Waits for an answer`}
				</PropertyRow>
			) : null}
			{run ? <RunRows issue={issue.number} run={run} /> : null}
			{isAsked || run || issue.state === "closed" ? null : (
				<PropertyRow icon={<StatusGlyph stage="pending" decorative />}>
					{t`Nothing runs`}
				</PropertyRow>
			)}
		</>
	);
}

function RunRows({ issue, run }: { issue: number; run: Run }) {
	const { t, i18n } = useLingui();
	const name = i18n._(JOBS[run.job]);
	const isRunning = isAtWork(run);
	return (
		<>
			<PropertyRow
				icon={
					<StatusGlyph stage={isRunning ? "active" : "pending"} decorative />
				}
				end={<Time date={run.created_at} format="compact" />}
			>
				{isRunning ? (
					<Trans>{name} is running</Trans>
				) : (
					<Trans>{name} waits to start</Trans>
				)}
			</PropertyRow>
			{isRunning && run.job === "build" ? (
				<PropertyRow icon={<span />}>
					<LiveCodeLink issue={issue} run={run.id}>
						{t`See the code`}
					</LiveCodeLink>
				</PropertyRow>
			) : null}
		</>
	);
}
