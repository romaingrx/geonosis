import type { Decision, Run } from "@geonosis/api/types";
import { isAtWork } from "./run-status";

interface WorkNow {
	isAsked: boolean;
	/** The run at work. Without one and without a question, the run that
	 *  waits to start. */
	run: Run | undefined;
}

/** What an issue waits for. An agent can ask and go on with its work. */
export function workNow(
	decisions: ReadonlyArray<Decision>,
	runs: ReadonlyArray<Run>,
): WorkNow {
	const isAsked = decisions.some(({ state }) => state.kind === "open");
	const atWork = runs.findLast((run) => isAtWork(run));
	return {
		isAsked,
		run: isAsked
			? atWork
			: (atWork ?? runs.findLast(({ status }) => status === "asked")),
	};
}
