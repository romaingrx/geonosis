import { Trans } from "@lingui/react/macro";
import { JobName } from "../../job-name";
import type { RunStep, SentenceProps } from "./line";

function Sentence({ author, change }: SentenceProps<"run_started">) {
	const job = <JobName job={change.job} />;
	return (
		<Trans>
			{author} started {job}
		</Trans>
	);
}

export const runStarted: RunStep<"run_started"> = {
	stage: () => "active",
	Sentence,
};
