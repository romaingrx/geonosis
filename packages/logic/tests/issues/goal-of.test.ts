import { describe, expect, it } from "vitest";
import { goalOf, type OpenDecision } from "../../src/issues";
import { makeIssue } from "../../src/testing";

const question = (
	goal: number | null,
	ofIssue: number | null,
): OpenDecision => ({
	id: "01a2d2bb-297a-7a39-859c-844deacd12d5",
	topic: "goal",
	question: "Do you want this goal as it is now?",
	goal,
	issue: makeIssue({ goal: ofIssue }),
	asked_at: "2026-12-29T10:00:00Z",
});

describe("the goal of a question", () => {
	it("is the one it asks about, before the one of its issue", () => {
		expect(goalOf(question(3, 4))).toBe(3);
		expect(goalOf(question(null, 4))).toBe(4);
		expect(goalOf(question(null, null))).toBeNull();
	});
});
