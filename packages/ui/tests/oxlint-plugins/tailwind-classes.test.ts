// @vitest-environment node
import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/tailwind-classes";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

const rule = plugin.rules["no-unknown-classes"];
if (!rule) throw new Error("plugin does not export no-unknown-classes");

// The theme tokens, the `@utility` classes and the custom variants below
// resolve only when the rule reads the @geonosis/ui stylesheet.

tester.run("no-unknown-classes", rule, {
	valid: [
		{
			name: "a stock utility",
			code: 'cn("flex p-2");',
		},
		{
			name: "theme tokens and a custom utility",
			code: 'cn("ease-standard duration-240 bg-muted overlay-dim");',
		},
		{
			name: "a custom variant",
			code: '<div className="detail-wide:grid" />;',
		},
	],
	invalid: [
		{
			name: "a class that Tailwind does not know",
			code: 'cn("p-2 no-scrollbar");',
			errors: [{ message: /Unknown class detected: no-scrollbar/ }],
		},
		{
			name: "a class in a className attribute",
			code: '<div className="toaster group" />;',
			errors: [{ message: /Unknown class detected: toaster/ }],
		},
		{
			name: "a class in a class constant",
			code: 'const ITEM_CLASS = "p-2 notaclass";',
			errors: [{ message: /Unknown class detected: notaclass/ }],
		},
	],
});

const canonical = plugin.rules["enforce-canonical-classes"];
if (!canonical)
	throw new Error("plugin does not export enforce-canonical-classes");

tester.run("enforce-canonical-classes", canonical, {
	valid: [
		{ name: "a canonical class", code: 'cn("w-88 data-disabled:opacity-50");' },
	],
	invalid: [
		{
			name: "an arbitrary width on the spacing scale",
			code: 'cn("w-[22rem]");',
			output: 'cn("w-88");',
			errors: [{ message: /can be simplified to "w-88"/ }],
		},
	],
});
