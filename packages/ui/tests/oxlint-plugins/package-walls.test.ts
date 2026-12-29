import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/package-walls";

RuleTester.describe = describe;
RuleTester.it = it;

const rule = plugin.rules["no-relative-escape"];
if (!rule) throw new Error("plugin does not export no-relative-escape");

const filename = "/repo/packages/logic/src/forms/index.ts";
const errors = [{ message: /leaves its package/ }];

new RuleTester({
	languageOptions: { parserOptions: { lang: "ts" } },
}).run("no-relative-escape", rule, {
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
