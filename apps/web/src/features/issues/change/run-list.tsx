import type { Run, RunStatus } from "@geonosis/logic/issues";
import {
	ActivityDetailText,
	ActivityDisclosure,
	ActivityEvent,
} from "@geonosis/ui/components/activity";
import { StatusGlyph, type StatusStage } from "@geonosis/ui/components/status";
import { Timeline } from "@geonosis/ui/components/timeline";
import { FoldSection } from "@geonosis/ui/patterns/section";
import { MoneyValue } from "@geonosis/ui/value";
import type { MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { JobName } from "../job-name";
import { OUTCOMES } from "../run-labels";
import { dollars } from "./dollars";
import { RunWords } from "./run-words";

const STATUSES: Readonly<
	Record<RunStatus, { label: MessageDescriptor; stage: StatusStage }>
> = {
	asked: { label: msg`Not started`, stage: "pending" },
	started: { label: msg`Running`, stage: "active" },
	...OUTCOMES,
};

/** Every run of the issue with what it said, from new to old. */
export function RunList({ runs }: { runs: ReadonlyArray<Run> }) {
	const { t } = useLingui();
	if (runs.length === 0) return null;
	return (
		<FoldSection
			title={t`Runs`}
			summary={plural(runs.length, { one: "# run", other: "# runs" })}
			defaultOpen={false}
		>
			<Timeline aria-label={t`Runs`}>
				{runs.toReversed().map((run) => (
					<RunItem key={run.id} run={run} />
				))}
			</Timeline>
		</FoldSection>
	);
}

function RunItem({ run }: { run: Run }) {
	const { i18n, t } = useLingui();
	const { label, stage } = STATUSES[run.status];
	const bullet = <StatusGlyph stage={stage} decorative />;
	const line = (
		<>
			<JobName job={run.job} />: {i18n._(label)}
		</>
	);
	const isEmpty =
		run.summary === null &&
		run.model_answered === null &&
		run.cost_micro_usd === null;
	if (isEmpty) {
		return (
			<ActivityEvent bullet={bullet} time={run.created_at}>
				{line}
			</ActivityEvent>
		);
	}
	return (
		<ActivityDisclosure bullet={bullet} time={run.created_at} summary={line}>
			{run.summary === null ? null : (
				<ActivityDetailText label={t`What it said`}>
					<RunWords summary={run.summary} />
				</ActivityDetailText>
			)}
			{run.model_answered === null ? null : (
				<ActivityDetailText label={t`Model`}>
					{run.model_answered}
				</ActivityDetailText>
			)}
			{run.cost_micro_usd === null ? null : (
				<ActivityDetailText label={t`Cost`}>
					<MoneyValue value={dollars(run.cost_micro_usd)} currency="USD" />
				</ActivityDetailText>
			)}
		</ActivityDisclosure>
	);
}
