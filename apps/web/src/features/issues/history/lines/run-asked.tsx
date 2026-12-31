import { Trans } from "@lingui/react/macro";
import { JobName } from "../../job-name";
import type { RunStep, SentenceProps } from "./line";

function Sentence({ author, change }: SentenceProps<"run_asked">) {
	const job = <JobName job={change.job} />;
	return (
		<Trans>
			{author} asked for {job}
		</Trans>
	);
}

export const runAsked: RunStep<"run_asked"> = {
	stage: () => "pending",
	Sentence,
};
