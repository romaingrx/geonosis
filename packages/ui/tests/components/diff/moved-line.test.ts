import { describe, expect, it } from "vitest";
import { movedLine } from "../../../src/components/diff/moved-line";

const BEFORE = `@@ -10,4 +10,4 @@ fn check()
 one
-two
+TWO
 three
 four`;

const at = (side: "additions" | "deletions", lineNumber: number) => ({
	side,
	lineNumber,
});

describe("movedLine", () => {
	it("follows a line when lines come in above it", () => {
		const after = `@@ -2,2 +2,3 @@
 a
+new
 b
@@ -10,4 +11,5 @@ fn check()
 one
+more
-two
+TWO
 three
 four`;
		expect(movedLine(BEFORE, after, at("additions", 12))).toEqual(
			at("additions", 14),
		);
		expect(movedLine(BEFORE, after, at("deletions", 11))).toEqual(
			at("deletions", 11),
		);
	});

	it("knows an unchanged line by its number on either side", () => {
		const before = `@@ -10,2 +20,2 @@\n one\n two`;
		const after = `@@ -10,2 +25,2 @@\n one\n two`;
		expect(movedLine(before, after, at("deletions", 11))).toEqual(
			at("additions", 26),
		);
	});

	it("gives what took the place of a line that is gone", () => {
		const after = `@@ -10,4 +10,3 @@ fn check()
 one
-two
 three
 four`;
		expect(movedLine(BEFORE, after, at("additions", 11))).toEqual(
			at("additions", 11),
		);
	});

	it("gives the last line when the end is gone", () => {
		const after = `@@ -10,1 +10,1 @@\n one`;
		expect(movedLine(BEFORE, after, at("additions", 13))).toEqual(
			at("additions", 10),
		);
	});

	it("finds nothing for a line that the patch does not hold", () => {
		expect(movedLine(BEFORE, BEFORE, at("additions", 99))).toBeUndefined();
	});
});
