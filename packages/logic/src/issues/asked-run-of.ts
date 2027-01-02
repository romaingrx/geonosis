import type { Decision, Run } from "@geonosis/api/types";

/** The run whose words a question shows, when it is about a run. */
export function askedRunOf(
	{ subject }: Decision,
	runs: ReadonlyArray<Run>,
): Run | undefined {
	if (subject.kind === "question") {
		return runs.find(({ id }) => id === subject.asker.run);
	}
	if (subject.kind === "map_change") {
		return runs.findLast(
			({ job, status }) => job === "plan" && status === "passed",
		);
	}
	return undefined;
}

/** The runs whose words the open questions show. */
export const askedRunIds = (
	decisions: ReadonlyArray<Decision>,
	runs: ReadonlyArray<Run>,
): ReadonlySet<string> =>
	new Set(
		decisions
			.filter(({ state }) => state.kind === "open")
			.flatMap((decision) => askedRunOf(decision, runs)?.id ?? []),
	);
