import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/assertions";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

const rule = plugin.rules["no-escape-assertion"];
if (!rule) throw new Error("plugin does not export no-escape-assertion");

const escape = { message: /Do not assert through `never` or `unknown`/ };

tester.run("no-escape-assertion", rule, {
	valid: [
		{ name: "a plain assertion", code: "const a = b as string;" },
		{ name: "an assertion to unknown", code: "const a = b as unknown;" },
		{
			name: "an angle-bracket assertion to unknown",
			code: "const a = <unknown>b;",
			languageOptions: { parserOptions: { lang: "ts" } },
		},
		{ name: "a const assertion", code: "const a = [1] as const;" },
		{ name: "satisfies", code: "const a = b satisfies string;" },
	],
	invalid: [
		{ name: "as never", code: "f(b as never);", errors: [escape] },
		{
			name: "as unknown as",
			code: "const a = b as unknown as string;",
			errors: [escape],
		},
		{
			name: "a parenthesized unknown assertion",
			code: "const a = (b as unknown) as string;",
			errors: [escape],
		},
		{
			name: "a chain of unknown assertions reports once",
			code: "const a = b as unknown as unknown as string;",
			errors: [escape],
		},
		{
			name: "an angle-bracket never assertion",
			code: "f(<never>b);",
			languageOptions: { parserOptions: { lang: "ts" } },
			errors: [escape],
		},
		{
			name: "an angle-bracket unknown chain",
			code: "const a = <string>(<unknown>b);",
			languageOptions: { parserOptions: { lang: "ts" } },
			errors: [escape],
		},
	],
});
