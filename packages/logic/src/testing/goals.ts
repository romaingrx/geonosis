import type { Goal } from "../goals";

export function makeGoal(fields: Partial<Goal> = {}): Goal {
	return {
		number: 3,
		product: "poggle",
		owner: "ada",
		edit: 1,
		version: "the goal",
		document: "0198c0de-0000-7000-8000-000000000003",
		approved: [],
		text: {
			outcome: "Constants are folded",
			why: "Programs start faster",
			horizon: "now",
			interface: "poggle build --fold",
			criteria: [
				{ id: "1", revision: 1, text: "It folds sums", check: "Run fold_sums" },
				{
					id: "2",
					revision: 1,
					text: "It keeps errors",
					check: "Read a trace",
				},
			],
		},
		...fields,
	};
}
