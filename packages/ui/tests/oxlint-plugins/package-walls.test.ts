import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/package-walls";

RuleTester.describe = describe;
RuleTester.it = it;

function ruleOf(name: string) {
	const rule = plugin.rules[name];
	if (!rule) throw new Error(`plugin does not export ${name}`);
	return rule;
}

const filename = "/repo/packages/logic/src/forms/index.ts";
const errors = [{ message: /leaves its package/ }];

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "ts" } },
});

tester.run("no-relative-escape", ruleOf("no-relative-escape"), {
	valid: [
		{
			name: "a file of the same package",
			filename,
			code: 'import { x } from "../errors";',
		},
		{
			name: "a package import",
			filename,
			code: 'import { t } from "@geonosis/i18n";',
		},
		{
			name: "a file outside the packages",
			filename: "/repo/knip.ts",
			code: 'import { x } from "../other";',
		},
	],
	invalid: [
		{
			name: "an import from an app",
			filename: "/repo/apps/web/src/main.tsx",
			code: 'import { cn } from "../../../packages/ui/src/lib/utils";',
			errors,
		},
		{
			name: "a re-export from another package",
			filename,
			code: 'export { cn } from "../../../ui/src/lib/utils";',
			errors,
		},
		{
			name: "an import from a package with a longer name",
			filename,
			code: 'import { x } from "../../../logic-extra/src/x";',
			errors,
		},
		{
			name: "a dynamic import",
			filename,
			code: 'const load = () => import("../../../ui/src/lib/utils");',
			errors,
		},
		{
			name: "a dynamic import with a plain template literal",
			filename,
			code: "const load = () => import(`../../../ui/src/lib/utils`);",
			errors,
		},
		{
			name: "an import type",
			filename,
			code: 'type X = import("../../../ui/src/lib/utils").X;',
			errors,
		},
	],
});

const refused = (name: string) => [
	{ message: new RegExp(`must not import \`${name}\``) },
];

tester.run("allowed-imports", ruleOf("allowed-imports"), {
	valid: [
		{
			name: "a package on the list",
			filename,
			code: 'import { client } from "@geonosis/api/client";',
		},
		{
			name: "a library on the list",
			filename,
			code: 'import { queryOptions } from "@tanstack/react-query";',
		},
		{
			name: "a file of the same package",
			filename,
			code: 'import { x } from "../errors";',
		},
		{
			name: "a test of a package",
			filename: "/repo/packages/logic/tests/forms.test.ts",
			code: 'import { renderHook } from "@testing-library/react";',
		},
		{
			name: "a package without a list",
			filename: "/repo/apps/web/src/app.tsx",
			code: 'import { StrictMode } from "react";',
		},
	],
	invalid: [
		{
			name: "React in logic",
			filename,
			code: 'import { useState } from "react";',
			errors: refused("react"),
		},
		{
			name: "a part of a library",
			filename,
			code: 'import { createRoot } from "react-dom/client";',
			errors: refused("react-dom"),
		},
		{
			name: "the router in logic",
			filename,
			code: 'import { redirect } from "@tanstack/react-router";',
			errors: refused("@tanstack/react-router"),
		},
		{
			name: "a package above",
			filename,
			code: 'import { Button } from "@geonosis/ui/button";',
			errors: refused("@geonosis/ui"),
		},
		{
			name: "a library that no list knows",
			filename,
			code: 'import { debounce } from "lodash";',
			errors: refused("lodash"),
		},
		{
			name: "React in i18n",
			filename: "/repo/packages/i18n/src/index.ts",
			code: 'import { I18nProvider } from "@lingui/react";',
			errors: refused("@lingui/react"),
		},
		{
			name: "a workspace package in contracts",
			filename: "/repo/packages/contracts/src/filters/index.ts",
			code: 'import { t } from "@geonosis/i18n";',
			errors: refused("@geonosis/i18n"),
		},
		{
			name: "logic in api",
			filename: "/repo/packages/api/src/testing/msw.ts",
			code: 'import { goalKeys } from "@geonosis/logic/goals";',
			errors: refused("@geonosis/logic"),
		},
		{
			name: "its own name",
			filename,
			code: 'import { x } from "@geonosis/logic/errors";',
			errors: [{ message: /through a relative path/ }],
		},
		{
			name: "a new package",
			filename: "/repo/packages/billing/src/index.ts",
			code: "export const x = 1;",
			errors: [{ message: /`packages\/billing` has no list/ }],
		},
		{
			name: "an import type",
			filename,
			code: 'type Node = import("react").ReactNode;',
			errors: refused("react"),
		},
	],
});
