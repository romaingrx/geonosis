import {
	costsOf,
	type Decision,
	type Run,
	workNow,
} from "@geonosis/logic/issues";
import { describe, expect, it } from "vitest";

const makeRun = (fields: Partial<Run> = {}): Run => ({
	id: "01a2c1ba-0000-7000-8000-000000000002",
	product: "shop",
	issue: { number: 7, attempt: 1 },
	job: "plan",
	place: { kind: "pod" },
	status: "passed",
	agent: null,
	model_answered: null,
	cost_micro_usd: null,
	description: null,
	conversation: { state: "missing" },
	summary: null,
	created_at: "2026-12-29T10:00:00Z",
	...fields,
});

const OPEN: Decision = {
	id: "01a2c1ba-0000-7000-8000-000000000001",
	product: "shop",
	subject: { kind: "goal", goal: 1 },
	version: "1",
	question: "Go on?",
	options: ["yes", "no"],
	state: { kind: "open", asked: "ada" },
};

describe("workNow", () => {
	const started = makeRun({ status: "started" });
	const asked = makeRun({ status: "asked" });

	it("names an open question before a run", () => {
		expect(workNow([OPEN], [started])).toEqual({ kind: "question" });
	});

	it("names a run at work before one that waits", () => {
		expect(workNow([], [started, asked])).toEqual({
			kind: "run",
			run: started,
		});
		expect(workNow([], [makeRun(), asked])).toEqual({
			kind: "run",
			run: asked,
		});
	});

	it("is nothing once every run is over", () => {
		expect(workNow([], [makeRun()])).toBeUndefined();
	});
});

describe("costsOf", () => {
	it("adds the runs of each job, and leaves out an unknown cost", () => {
		expect(
			costsOf([
				makeRun({ cost_micro_usd: 1 }),
				makeRun({ job: "build", cost_micro_usd: 2 }),
				makeRun({ cost_micro_usd: 3 }),
				makeRun({ job: "check" }),
			]),
		).toEqual([
			{ job: "plan", microUsd: 4 },
			{ job: "build", microUsd: 2 },
		]);
	});
});
