import { Time } from "@geonosis/ui/components/timezone";
import { Trans } from "@lingui/react/macro";
import { JobName } from "../../job-name";
import type { RunStep, SentenceProps } from "./line";

function Sentence({ author, change }: SentenceProps<"run_renewed">) {
	const job = <JobName job={change.job} />;
	const from = <Moment date={change.from} />;
	const to = <Moment date={change.to} />;
	return (
		<Trans>
			{author} moved the end of {job}: {from} → {to}
		</Trans>
	);
}

function Moment({ date }: { date: string }) {
	return (
		<strong>
			<Time date={date} format="absolute" showTime tooltip={false} />
		</strong>
	);
}

export const runRenewed: RunStep<"run_renewed"> = {
	stage: () => "active",
	Sentence,
};
