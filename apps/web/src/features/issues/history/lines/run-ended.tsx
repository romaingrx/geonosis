import { Trans, useLingui } from "@lingui/react/macro";
import { CAUSES, OUTCOMES } from "../labels";
import { JobName } from "./job-name";
import type { LineProps } from "./line";
import { RunLine } from "./run-line";

export function RunEndedLine({
	author,
	at,
	change,
	steps,
}: LineProps<"run_ended">) {
	const { i18n } = useLingui();
	const { label, stage } = OUTCOMES[change.outcome];
	const job = <JobName job={change.job} />;
	const outcome = <strong>{i18n._(label)}</strong>;
	const cause = change.cause === null ? null : i18n._(CAUSES[change.cause]);
	return (
		<RunLine stage={stage} at={at} steps={steps}>
			{cause === null ? (
				<Trans>
					{author} ended {job}: {outcome}
				</Trans>
			) : (
				<Trans>
					{author} ended {job}: {outcome}, {cause}
				</Trans>
			)}
		</RunLine>
	);
}
