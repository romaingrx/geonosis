import type { LineOrigins, OriginCommit } from "@geonosis/api/types";
import { describe, expect, it } from "vitest";
import { commitOfLine } from "../../src/issues";

const commit = (letter: string): OriginCommit => ({
	commit: letter.repeat(40),
	subject: letter,
	author: null,
	at: null,
	origin: { kind: "commit" },
});
const [A, B] = [commit("a"), commit("b")];
const ORIGINS: LineOrigins = {
	base: "c".repeat(40),
	ranges: [
		{ first: 1, last: 3, commit: A.commit },
		{ first: 4, last: 4, commit: B.commit },
		{ first: 5, last: 9, commit: A.commit },
	],
	commits: [B, A],
};

describe("the commit of a line", () => {
	it.each([
		[1, A],
		[3, A],
		[4, B],
		[5, A],
		[9, A],
		[10, undefined],
	])("line %i", (line, expected) => {
		expect(commitOfLine(ORIGINS, line)).toBe(expected);
	});
});
