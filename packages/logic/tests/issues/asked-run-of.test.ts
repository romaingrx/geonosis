import {
	askedRunIds,
	askedRunOf,
	type Decision,
	type DecisionSubject,
	type Run,
} from "@geonosis/logic/issues";
import { describe, expect, it } from "vitest";

const makeRun = (id: string, fields: Partial<Run> = {}): Run => ({
	id,
	product: "shop",
	issue: { number: 7, attempt: 1 },
	job: "plan",
	place: { kind: "pod" },
	status: "passed",
	agent: null,
	model_answered: null,
	cost_micro_usd: null,
	description: null,
	setup: null,
	conversation: { state: "missing" },
	summary: null,
	created_at: "2026-12-29T10:00:00Z",
	...fields,
});

const makeDecision = (
	subject: DecisionSubject,
	fields: Partial<Decision> = {},
): Decision => ({
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "shop",
	subject,
	version: "1",
	question: "Go on?",
	input: { kind: "pick", options: ["yes", "no"] },
	state: { kind: "open", asked: "ada" },
	...fields,
});

const PLANS = [
	makeRun("first plan"),
	makeRun("newest plan"),
	makeRun("failed plan", { status: "failed" }),
	makeRun("build", { job: "build" }),
];

describe("askedRunOf", () => {
	it("is the run that asked", () => {
		const question = makeDecision({
			kind: "question",
			issue: 7,
			asker: { kind: "run", run: "build" },
		});
		expect(askedRunOf(question, PLANS)?.id).toBe("build");
	});

	it("is the newest plan that passed for a change of the map", () => {
		const change = makeDecision({ kind: "map_change", issue: 7 });
		expect(askedRunOf(change, PLANS)?.id).toBe("newest plan");
	});

	it("is none for a goal", () => {
		const goal = makeDecision({ kind: "goal", goal: 3 });
		expect(askedRunOf(goal, PLANS)).toBeUndefined();
	});
});

describe("askedRunIds", () => {
	it("leaves out the questions that have an answer", () => {
		const answered = makeDecision(
			{ kind: "question", issue: 7, asker: { kind: "run", run: "first plan" } },
			{
				state: {
					kind: "answered",
					asked: "ada",
					answer: {
						option: "yes",
						reason: null,
						by: { kind: "person", login: "ada" },
						at: "2026-12-29T10:00:00Z",
					},
				},
			},
		);
		const open = makeDecision({
			kind: "question",
			issue: 7,
			asker: { kind: "run", run: "build" },
		});
		expect(askedRunIds([answered, open], PLANS)).toEqual(new Set(["build"]));
	});
});
