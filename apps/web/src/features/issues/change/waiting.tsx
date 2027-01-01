import type { Decision, Run } from "@geonosis/logic/issues";
import { Trans } from "@lingui/react/macro";
import { JobName } from "../job-name";

interface WaitingProps {
	subject: Decision["subject"];
	/** The login of the person who has to answer. */
	asked: string;
	runs: ReadonlyArray<Run>;
}

export function Waiting({ subject, asked, runs }: WaitingProps) {
	if (subject.kind !== "question") return <Trans>Waits for {asked}</Trans>;
	const { asker } = subject;
	const run = runs.find(({ id }) => id === asker.run);
	return asker.kind === "run" && run ? (
		<Trans>
			<JobName job={run.job} /> asks {asked}
		</Trans>
	) : (
		<Trans>Geonosis asks {asked}</Trans>
	);
}
