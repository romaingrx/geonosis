import { Trans } from "@lingui/react/macro";
import { JobName } from "./job-name";
import type { LineProps } from "./line";
import { RunLine } from "./run-line";

export function RunAskedLine({
	author,
	at,
	change,
	steps,
}: LineProps<"run_asked">) {
	const job = <JobName job={change.job} />;
	return (
		<RunLine stage="pending" at={at} steps={steps}>
			<Trans>
				{author} asked for {job}
			</Trans>
		</RunLine>
	);
}
