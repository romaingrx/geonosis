import {
	type ChangeDetails,
	type Issue,
	issueStates,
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
	const { label } = ISSUE_STATES[issue.state];
	const isClosed = issue.state === "closed";
	const step = issueStates.indexOf(issue.state) + 1;
	const total = issueStates.length;
	return (
		<PropertyGroup title={t`Status`}>
			<PropertyRow
				icon={
					<StatusGlyph
						stage={isClosed ? "done" : "active"}
						progress={step / total}
						decorative
					/>
				}
				end={isClosed ? null : t`Step ${step} of ${total}`}
			>
				{i18n._(label)}
			</PropertyRow>
			{change ? (
				<NowRow issue={issue} change={change} />
			) : isLoading ? (
				<PropertyRow>
					<Skeleton className="h-4 w-32" />
				</PropertyRow>
			) : null}
		</PropertyGroup>
	);
}

interface NowRowProps {
	issue: Issue;
	change: ChangeDetails;
}

function NowRow({ issue, change: { decisions, runs } }: NowRowProps) {
	const { t, i18n } = useLingui();
	const now = workNow(decisions, runs);
	if (now === undefined) {
		return issue.state === "closed" ? null : (
			<PropertyRow icon={<StatusGlyph stage="pending" decorative />}>
				{t`Nothing runs`}
			</PropertyRow>
		);
	}
	if (now.kind === "question") {
		return (
			<PropertyRow icon={<StatusDot tone="accent" decorative />}>
				{t`Waits for an answer`}
			</PropertyRow>
		);
	}
	const { id, job, status, created_at: since } = now.run;
	const name = i18n._(JOBS[job]);
	const isRunning = status === "started";
	return (
		<>
			<PropertyRow
				icon={
					<StatusGlyph stage={isRunning ? "active" : "pending"} decorative />
				}
				end={<Time date={since} format="compact" />}
			>
				{isRunning ? (
					<Trans>{name} is running</Trans>
				) : (
					<Trans>{name} waits to start</Trans>
				)}
			</PropertyRow>
			{isRunning && job === "build" ? (
				<PropertyRow icon={<span />}>
					<LiveCodeLink issue={issue.number} run={id}>
						{t`See the code`}
					</LiveCodeLink>
				</PropertyRow>
			) : null}
		</>
	);
}
