import type { ChangeDetails, Issue } from "../issues";

type Cover = ChangeDetails["covers"][number];

export function makeIssue(fields: Partial<Issue> = {}): Issue {
	return {
		number: 7,
		product: "poggle",
		title: "Draw the map",
		state: "build",
		owner: "ada",
		goal: null,
		...fields,
	};
}

export function makeCover(fields: Partial<Cover> = {}): Cover {
	return {
		covered: { kind: "criterion", id: "date", revision: 1 },
		text: "It shows a date",
		check: "Open it",
		is_proven: false,
		...fields,
	};
}
