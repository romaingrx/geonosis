import type { Comment, CommentReply } from "../comments";
import type { ChangeDetails, Issue, Run } from "../issues";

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

const AT = "2026-12-29T10:00:00Z";

/** Its `id` must be unique on a page. */
export function makeComment(
	fields: Pick<Comment, "id"> & Partial<Comment>,
): Comment {
	return {
		about: {
			kind: "cover",
			cover: { kind: "criterion", id: "date", revision: 2 },
		},
		words: "It shows a date",
		text: "Ours or theirs?",
		by: "bob",
		at: AT,
		replies: [],
		resolved: null,
		...fields,
	};
}

export function makeReply(fields: Partial<CommentReply> = {}): CommentReply {
	return {
		id: "01a2c1ba-0000-7000-8000-900000000001",
		text: "Ours",
		by: "ada",
		at: AT,
		...fields,
	};
}

export function makeRun(fields: Partial<Run> = {}): Run {
	return {
		id: "01a2c1ba-0000-7000-8000-0000000000a1",
		job: "build",
		product: "shop",
		place: { kind: "pod" },
		issue: { number: 7, attempt: 1 },
		status: "started",
		agent: null,
		model_answered: null,
		cost_micro_usd: null,
		summary: null,
		conversation: null,
		description: null,
		setup: null,
		created_at: "2026-12-31T10:00:00Z",
		...fields,
	};
}
