import { Trans } from "@lingui/react/macro";
import { JobName } from "./job-name";
import type { LineProps } from "./line";
import { RunLine } from "./run-line";

export function RunStartedLine({
	author,
	at,
	change,
	steps,
}: LineProps<"run_started">) {
	const job = <JobName job={change.job} />;
	return (
		<RunLine stage="active" at={at} steps={steps}>
			<Trans>
				{author} started {job}
			</Trans>
		</RunLine>
	);
}
