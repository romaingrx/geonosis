import type { IssueEvent } from "@geonosis/logic/issues";
import type { EventOf, OtherKind, RunKind } from "./lines/line";

type RunEvent = EventOf<RunKind>;

/** One line of the history. The steps of one run share a line. */
export type HistoryItem =
	| {
			kind: "run";
			/** The newest step, which the line shows. */
			event: RunEvent;
			/** The steps before it, from new to old. */
			earlier: ReadonlyArray<RunEvent>;
	  }
	| { kind: "other"; event: EventOf<OtherKind> };

/** Both go from new to old. */
export function historyItems(
	events: ReadonlyArray<IssueEvent>,
): ReadonlyArray<HistoryItem> {
	const items: HistoryItem[] = [];
	const runs = new Map<string, RunEvent[]>();
	for (const event of events) {
		const { change } = event;
		if (!("run" in change)) {
			items.push({ kind: "other", event: { ...event, change } });
			continue;
		}
		const step: RunEvent = { ...event, change };
		const steps = runs.get(change.run);
		if (steps) {
			steps.push(step);
			continue;
		}
		const earlier: RunEvent[] = [];
		runs.set(change.run, earlier);
		items.push({ kind: "run", event: step, earlier });
	}
	return items;
}
