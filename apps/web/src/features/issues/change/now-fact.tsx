import type { ChangeDetails, Run } from "@geonosis/logic/issues";
import { Time } from "@geonosis/ui/components/timezone";
import { KeyFact } from "@geonosis/ui/patterns/detail-layout";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { LiveCodeLink } from "../code/live-code-link";
import { JobName } from "../job-name";
import { JOBS } from "../run-labels";

interface NowFactProps {
	issue: number;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
	missing: ReactNode;
}

/** What the issue waits for. A question comes before a run, because a person can act on it. */
export function NowFact({ issue, change, missing }: NowFactProps) {
	const { t, i18n } = useLingui();
	const label = t`Now`;
	if (!change) return <KeyFact label={label} value={missing} />;
	const { decisions, runs } = change;
	const atWork = runs.findLast(({ status }) => status === "started");
	const running = atWork && <Running issue={issue} run={atWork} />;
	if (decisions.some(({ state }) => state.kind === "open")) {
		const hint = atWork && (
			<>
				<JobName job={atWork.job} /> {running}
			</>
		);
		return <KeyFact label={label} value={t`Waits for an answer`} hint={hint} />;
	}
	const run = atWork ?? runs.findLast(({ status }) => status === "asked");
	if (!run) return <KeyFact label={label} value={t`Nothing runs`} />;
	const since = <Time date={run.created_at} format="compact" />;
	return (
		<KeyFact
			label={label}
			value={i18n._(JOBS[run.job])}
			hint={running ?? <Trans>Waiting, {since}</Trans>}
		/>
	);
}

function Running({ issue, run }: { issue: number; run: Run }) {
	const { t } = useLingui();
	const since = <Time date={run.created_at} format="compact" />;
	return (
		<>
			<Trans>Running, {since}</Trans>
			{run.job === "build" && (
				<div>
					<LiveCodeLink issue={issue} run={run.id}>
						{t`See the code`}
					</LiveCodeLink>
				</div>
			)}
		</>
	);
}
