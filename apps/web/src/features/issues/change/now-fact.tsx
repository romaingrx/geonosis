import type { ChangeDetails } from "@geonosis/logic/issues";
import { Time } from "@geonosis/ui/components/timezone";
import { KeyFact } from "@geonosis/ui/patterns/detail-layout";
import { Trans, useLingui } from "@lingui/react/macro";
import { JOBS } from "../run-labels";

/** What the issue waits for. A question comes before a run, because a person can act on it. */
export function NowFact({
	change: { decisions, runs },
}: {
	change: Pick<ChangeDetails, "decisions" | "runs">;
}) {
	const { t, i18n } = useLingui();
	const label = t`Now`;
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
					<Trans>Running, asked {since}</Trans>
				) : (
					<Trans>Waits to start, asked {since}</Trans>
				)
			}
		/>
	);
}
