import type { Issue } from "../issues";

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
