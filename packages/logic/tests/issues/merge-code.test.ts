import {
	codeOf,
	type Decision,
	type DecisionSubject,
	gitHubUrl,
	isSameCode,
	openMerge,
	type PartDifference,
} from "@geonosis/logic/issues";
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
	options: ["yes", "no"],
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

describe("codeOf", () => {
	it("is the code of a merge, and nothing for other questions", () => {
		expect(codeOf(MERGE)).toEqual([SHOP]);
		expect(codeOf(GOAL)).toEqual([]);
	});
});

describe("openMerge", () => {
	it("is the merge without an answer", () => {
		const waiting = ask("2", MERGE);
		expect(
			openMerge([ask("0", GOAL), ask("1", MERGE, ANSWERED), waiting]),
		).toBe(waiting);
	});

	it("is undefined when no merge waits", () => {
		expect(
			openMerge([ask("0", GOAL), ask("1", MERGE, ANSWERED)]),
		).toBeUndefined();
	});
});

describe("isSameCode", () => {
	it("compares the commits, not the titles", () => {
		expect(isSameCode([SHOP, DOCS], [{ ...SHOP, title: "Date" }, DOCS])).toBe(
			true,
		);
	});

	it.each([
		["another commit", [{ ...SHOP, head: "c3" }, DOCS]],
		["another base", [{ ...SHOP, base: "c3" }, DOCS]],
		["another order", [DOCS, SHOP]],
		["a part less", [SHOP]],
		["a part more", [SHOP, DOCS, SHOP]],
	])("sees %s", (_, other) => {
		expect(isSameCode([SHOP, DOCS], other)).toBe(false);
	});
});

describe("gitHubUrl", () => {
	it("compares both commits", () => {
		expect(gitHubUrl(SHOP)).toBe("https://github.com/ada/shop/compare/a1...b2");
	});
});
