import type { Decision, Run } from "@geonosis/api/types";
import { isAtWork } from "./run-status";

type WorkNow = { kind: "question" } | { kind: "run"; run: Run };

/** What an issue waits for. A question comes before a run, because a person
 *  can act on it. */
export function workNow(
	decisions: ReadonlyArray<Decision>,
	runs: ReadonlyArray<Run>,
): WorkNow | undefined {
	if (decisions.some(({ state }) => state.kind === "open")) {
		return { kind: "question" };
	}
	const next =
		runs.findLast((run) => isAtWork(run)) ??
		runs.findLast(({ status }) => status === "asked");
	return next && { kind: "run", run: next };
}
