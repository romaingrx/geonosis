import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/comments";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

const rule = plugin.rules["max-lines"];
if (!rule) throw new Error("plugin does not export max-lines");

const tooLong = { message: /at most 3 lines of text/ };

tester.run("max-lines", rule, {
	valid: [
		{ name: "three lines", code: "// a\n// b\n// c\nrun();" },
		{
			name: "three lines of text in a block",
			code: "/**\n * a\n *\n * b\n * c\n */\nrun();",
		},
		{
			name: "two comments with a line between them",
			code: "// a\n// b\n\n// c\n// d\nrun();",
		},
		{
			name: "a comment after each value",
			code: "const sizes = [\n\t1, // a\n\t2, // b\n\t3, // c\n\t4, // d\n];",
		},
		{
			name: "a directive above three lines",
			code: "// oxlint-disable-next-line no-alert -- a\n// b\n// c\n// d\nrun();",
		},
		{
			name: "a type directive below three lines",
			code: "// a\n// b\n// c\n// @ts-expect-error d\nrun();",
		},
	],
	invalid: [
		{
			name: "four lines",
			code: "// a\n// b\n// c\n// d\nrun();",
			errors: [tooLong],
		},
		{
			name: "four lines of text in a block",
			code: "/**\n * a\n * b\n * c\n * d\n */\nrun();",
			errors: [tooLong],
		},
		{
			name: "four lines in JSX",
			code: "const view = <p>{/* a\nb\nc\nd */}</p>;",
			errors: [tooLong],
		},
	],
});
