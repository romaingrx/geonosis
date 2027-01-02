import type { Run } from "@geonosis/logic/issues";
import { ActivityDetailText } from "@geonosis/ui/components/activity";
import { MoneyValue } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { dollars } from "../change/dollars";
import { RunWords } from "../change/run-words";
import type { Comments } from "../comments/use-comments";

export const hasDetails = (run: Run) =>
	run.summary !== null ||
	run.model_answered !== null ||
	run.cost_micro_usd !== null;

/** What a run said, and what it took. */
export function RunDetails({
	run,
	comments,
}: {
	run: Run;
	comments: Comments | undefined;
}) {
	const { t } = useLingui();
	return (
		<>
			{run.summary === null ? null : (
				<ActivityDetailText label={t`What it said`}>
					<RunWords run={run} comments={comments} place="history" />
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
		</>
	);
}
