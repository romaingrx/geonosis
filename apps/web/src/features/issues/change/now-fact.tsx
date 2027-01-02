import type { ChangeDetails } from "@geonosis/logic/issues";
import { Time } from "@geonosis/ui/components/timezone";
import { KeyFact } from "@geonosis/ui/patterns/detail-layout";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { LiveCodeLink } from "../code/live-code-link";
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
	if (decisions.some(({ state }) => state.kind === "open")) {
		return <KeyFact label={label} value={t`Waits for an answer`} />;
	}
	const run =
		runs.findLast(({ status }) => status === "started") ??
		runs.findLast(({ status }) => status === "asked");
	if (!run) return <KeyFact label={label} value={t`Nothing runs`} />;
	const since = <Time date={run.created_at} format="compact" />;
	return (
		<KeyFact
			label={label}
			value={i18n._(JOBS[run.job])}
			hint={
				run.status === "started" ? (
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
				) : (
					<Trans>Waiting, {since}</Trans>
				)
			}
		/>
	);
}
