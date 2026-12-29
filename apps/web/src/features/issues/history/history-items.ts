import type { IssueEvent } from "@geonosis/logic/issues";

/** One line of the history. The steps of one run share a line. */
export interface HistoryItem {
	/** The newest event, which the line shows. */
	event: IssueEvent;
	/** The steps of the same run before it, from new to old. */
	earlier: ReadonlyArray<IssueEvent>;
}

function runOf({ change }: IssueEvent): string | null {
	return "run" in change ? change.run : null;
}

/** Both go from new to old. */
export function historyItems(
	events: ReadonlyArray<IssueEvent>,
): ReadonlyArray<HistoryItem> {
	const items: HistoryItem[] = [];
	const runs = new Map<string, IssueEvent[]>();
	for (const event of events) {
		const run = runOf(event);
		const steps = run === null ? undefined : runs.get(run);
		if (steps) {
			steps.push(event);
			continue;
		}
		const earlier: IssueEvent[] = [];
		if (run !== null) runs.set(run, earlier);
		items.push({ event, earlier });
	}
	return items;
}
