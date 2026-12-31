import { Trans, useLingui } from "@lingui/react/macro";
import { JobName } from "../../job-name";
import { OUTCOMES } from "../../run-labels";
import { CAUSES } from "../labels";
import type { RunStep, SentenceProps } from "./line";

function Sentence({ author, change }: SentenceProps<"run_ended">) {
	const { i18n } = useLingui();
	const { label } = OUTCOMES[change.outcome];
	const job = <JobName job={change.job} />;
	const outcome = <strong>{i18n._(label)}</strong>;
	if (change.cause === null) {
		return (
			<Trans>
				{author} ended {job}: {outcome}
			</Trans>
		);
	}
	const cause = i18n._(CAUSES[change.cause]);
	return (
		<Trans>
			{author} ended {job}: {outcome}, {cause}
		</Trans>
	);
}

export const runEnded: RunStep<"run_ended"> = {
	stage: ({ outcome }) => OUTCOMES[outcome].stage,
	Sentence,
};
