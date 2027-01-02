import {
	codeOf,
	type Decision,
	type DecisionSubject,
	gitHubUrl,
	openMergeOf,
	type PartDifference,
	staleCode,
} from "@geonosis/logic/issues";
import { makeRun } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";

const SHOP: PartDifference = {
	repo: "ada/shop",
	base: "a1",
	head: "b2",
	title: null,
};
const DOCS: PartDifference = { ...SHOP, repo: "ada/docs" };
const MERGE: DecisionSubject = { kind: "merge", issue: 7, code: [SHOP] };
const GOAL: DecisionSubject = { kind: "goal", goal: 3 };

const OPEN: Decision["state"] = { kind: "open", asked: "ada" };

const ask = (
	id: string,
	subject: DecisionSubject,
	state: Decision["state"] = OPEN,
): Decision => ({
	id,
	product: "shop",
	subject,
	version: "1",
	question: "Go on?",
	input: { kind: "pick", options: ["yes", "no"] },
	state,
});
const ANSWERED: Decision["state"] = {
	kind: "answered",
	asked: "ada",
	answer: {
		option: "yes",
		reason: null,
		by: { kind: "person", login: "ada" },
		at: "2026-12-31T10:00:00Z",
	},
};

const merge = (id: string, code: PartDifference[], state?: Decision["state"]) =>
	ask(id, { kind: "merge", issue: 7, code }, state);

describe("codeOf", () => {
	it("is the code of a merge, and nothing for other questions", () => {
		expect(codeOf(MERGE)).toEqual([SHOP]);
		expect(codeOf(GOAL)).toEqual([]);
	});
});

describe("staleCode", () => {
	const CODE = [SHOP, DOCS];

	it("is null while the question waits", () => {
		const decisions = [merge("1", CODE), merge("2", [SHOP])];
		expect(staleCode(decisions, "1", CODE)).toBeNull();
	});

	it("is null after the answer, until other code waits", () => {
		const answered = merge("1", CODE, ANSWERED);
		const titled = merge("2", [{ ...SHOP, title: "Date" }, DOCS]);
		expect(staleCode([ask("0", GOAL), answered], "1", CODE)).toBeNull();
		expect(staleCode([answered, titled], "1", CODE)).toBeNull();
	});

	it.each([
		["another commit", [{ ...SHOP, head: "c3" }, DOCS]],
		["another base", [{ ...SHOP, base: "c3" }, DOCS]],
		["another order", [DOCS, SHOP]],
		["a part less", [SHOP]],
		["a part more", [SHOP, DOCS, SHOP]],
	])("sees %s", (_, code) => {
		const waiting = merge("2", code);
		expect(staleCode([merge("1", CODE, ANSWERED), waiting], "1", CODE)).toEqual(
			{ reason: "changed", waiting },
		);
	});

	it("is settled when the question is gone", () => {
		const waiting = merge("2", CODE);
		expect(staleCode([waiting], "1", CODE)).toEqual({
			reason: "settled",
			waiting,
		});
		expect(staleCode([], "1", CODE)).toEqual({
			reason: "settled",
			waiting: undefined,
		});
	});
});

describe("gitHubUrl", () => {
	it("compares both commits", () => {
		expect(gitHubUrl(SHOP)).toBe("https://github.com/ada/shop/compare/a1...b2");
	});
});

describe("the open question about what a build made", () => {
	const older = makeRun({ id: "older", status: "passed" });
	const newest = makeRun({ id: "newest", status: "passed" });
	const runs = [older, newest, makeRun({ id: "review", job: "review" })];
	const open = ask("open", MERGE);

	it("belongs to the newest build only", () => {
		const change = { runs, decisions: [ask("goal", GOAL), open] };
		expect(openMergeOf(newest, change)).toBe(open);
		expect(openMergeOf(older, change)).toBeUndefined();
	});

	it("is gone after its answer", () => {
		const decisions = [ask("open", MERGE, ANSWERED)];
		expect(openMergeOf(newest, { runs, decisions })).toBeUndefined();
	});
});
