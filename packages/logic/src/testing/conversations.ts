import type {
	AtifAction,
	AtifCanonical,
	AtifChange,
	AtifRecord,
	AtifStep,
	AtifTrajectory,
} from "@geonosis/api/types";

/** ATIF events of one run, one second after the other. */
export function atifRecords(trajectory = "main") {
	let count = 0;
	const now = () => new Date(Date.UTC(2027, 0, 1, 19, 38, count)).toISOString();
	const event = (change: AtifChange): AtifRecord => {
		count += 1;
		return {
			type: "event",
			trajectory_id: trajectory,
			event: {
				event_id: `${trajectory}-${count}`,
				timestamp: now(),
				...change,
			},
		};
	};
	const agent = (step: Omit<AtifStep, "source">) =>
		event({ step: { source: "agent", ...step } });
	return {
		start: (patch: AtifTrajectory) => event({ trajectory: patch }),
		message: (text: string) =>
			event({ step: { source: "user", content: [{ text }] } }),
		words: (text: string) => agent({ content: [{ text }] }),
		thought: (text?: string) => agent({ content: [{ reasoning: { text } }] }),
		shortened: (summary?: string) =>
			event({ step: { source: "system", compaction: { summary } } }),
		call: (
			action_id: string,
			name: string,
			canonical?: AtifCanonical,
			args?: AtifAction["arguments"],
		) =>
			agent({
				content: [{ action_id }],
				actions: [{ action_id, name, arguments: args, canonical }],
			}),
		result: (action_id: string, text: string, errored = false) =>
			event({
				action: { action_id, errored, output: [{ text }], end_time: now() },
			}),
	};
}
