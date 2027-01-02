import { markdownLine } from "@geonosis/ui/components/markdown";
import { describe, expect, it } from "vitest";

describe("markdownLine", () => {
	it.each([
		[
			"Call **Ann** at [the group](https://group.test).",
			"Call Ann at the group.",
		],
		["# Visit\n\nThe door is *here*.", "Visit The door is here."],
		["- first\n- second\n  - third", "first second third"],
		["> quoted\n\n---\n\nend", "quoted end"],
		["one  \ntwo", "one two"],
		["one\n\n&nbsp;\n\ntwo", "one two"],
		["| a | **b** |\n| - | - |\n| 1 |  |", "a b 1"],
		["Ann &amp; Bob &lt;3", "Ann & Bob <3"],
		["```\n&#917601; &amp;\n```", "&#917601; &amp;"],
	])("reads %j as one line", (source, line) => {
		expect(markdownLine(source)).toBe(line);
	});
});
