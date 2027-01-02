import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/layers";

RuleTester.describe = describe;
RuleTester.it = it;

function ruleOf(name: string) {
	const rule = plugin.rules[name];
	if (!rule) throw new Error(`plugin does not export ${name}`);
	return rule;
}

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "ts" } },
});

const SRC = "/repo/apps/web/src";
const component = `${SRC}/components/page.tsx`;
const upward = [
	{ message: /`components` \(level 3\) must not import `features`/ },
];

tester.run("levels", ruleOf("levels"), {
	valid: [
		{
			name: "a lower level",
			filename: component,
			code: 'import { useDestinations } from "../commands/use-destinations";',
		},
		{
			name: "the same level",
			filename: `${SRC}/main.tsx`,
			code: 'import { App } from "./app";',
		},
		{
			name: "a style sheet",
			filename: `${SRC}/main.tsx`,
			code: 'import "./styles.css";',
		},
		{
			name: "the address of a style sheet",
			filename: `${SRC}/main.tsx`,
			code: 'import url from "./styles.css?url";',
		},
		{
			name: "a package",
			filename: component,
			code: 'import { Button } from "@geonosis/ui/button";',
		},
		{
			name: "a test",
			filename: "/repo/apps/web/tests/app.tsx",
			code: 'import { router } from "../src/router";',
		},
	],
	invalid: [
		{
			name: "a higher level",
			filename: component,
			code: 'import { GoalWords } from "../features/goals/goal-words";',
			errors: upward,
		},
		{
			name: "a type",
			filename: component,
			code: 'import type { Box } from "../features/maps/drawing";',
			errors: upward,
		},
		{
			name: "a re-export",
			filename: component,
			code: 'export * from "../features/maps/drawing";',
			errors: upward,
		},
		{
			name: "a named re-export",
			filename: component,
			code: 'export { drawMap } from "../features/maps/drawing";',
			errors: upward,
		},
		{
			name: "a dynamic import",
			filename: component,
			code: 'const load = () => import("../features/maps/drawing");',
			errors: upward,
		},
		{
			name: "an import type",
			filename: component,
			code: 'type Box = import("../features/maps/drawing").Box;',
			errors: upward,
		},
		{
			name: "a path that leaves src and comes back",
			filename: component,
			code: 'export * from "../../src/features/maps/drawing";',
			errors: upward,
		},
		{
			name: "a file in a new folder",
			filename: `${SRC}/helpers/words.ts`,
			code: "export const x = 1;",
			errors: [{ message: /`src\/helpers` is in no level/ }],
		},
		{
			name: "an import from a new folder",
			filename: component,
			code: 'import { x } from "../helpers/words";',
			errors: [{ message: /`src\/helpers` is in no level/ }],
		},
	],
});

const goal = `${SRC}/features/goals/new-goal-form.tsx`;

tester.run("feature-order", ruleOf("feature-order"), {
	valid: [
		{
			name: "the embeds of a lower feature",
			filename: goal,
			code: 'import { useMappedProducts } from "../maps/embeds";',
		},
		{
			name: "a file of the same feature",
			filename: goal,
			code: 'import { GoalWords } from "./goal-words";',
		},
		{
			name: "a page of a route",
			filename: `${SRC}/routes/goals.new.tsx`,
			code: 'import { NewGoalForm } from "../features/goals/new-goal-form";',
		},
	],
	invalid: [
		{
			name: "another file of a lower feature",
			filename: goal,
			code: 'import { drawMap } from "../maps/drawing";',
			errors: [{ message: /only through its `embeds.ts`/ }],
		},
		{
			name: "a dynamic import of another file",
			filename: goal,
			code: 'const load = () => import("../maps/drawing");',
			errors: [{ message: /only through its `embeds.ts`/ }],
		},
		{
			name: "the embeds of a higher feature",
			filename: goal,
			code: 'import { IssueList } from "../issues/embeds";',
			errors: [{ message: /`goals` must not import `issues`/ }],
		},
		{
			name: "its own embeds",
			filename: goal,
			code: 'import { GoalWords } from "./embeds";',
			errors: [{ message: /is for the other features/ }],
		},
		{
			name: "a new feature",
			filename: `${SRC}/features/budget/budget-page.tsx`,
			code: "export const x = 1;",
			errors: [{ message: /`budget` has no place/ }],
		},
		{
			name: "the embeds of a new feature",
			filename: goal,
			code: 'import { Budget } from "../budget/embeds";',
			errors: [{ message: /`budget` has no place/ }],
		},
	],
});

tester.run("feature-folders", ruleOf("feature-folders"), {
	valid: [
		{
			name: "a folder named after its concept",
			filename: `${SRC}/features/issues/history/history.tsx`,
			code: "export const x = 1;",
		},
		{
			name: "a folder by type outside a feature",
			filename: `${SRC}/components/page.tsx`,
			code: "export const x = 1;",
		},
	],
	invalid: [
		{
			name: "a folder by type",
			filename: `${SRC}/features/issues/hooks/use-issue.ts`,
			code: "export const x = 1;",
			errors: [{ message: /by type in `hooks\/`/ }],
		},
		{
			name: "a folder by type further down",
			filename: `${SRC}/features/issues/change/components/row.tsx`,
			code: "export const x = 1;",
			errors: [{ message: /by type in `components\/`/ }],
		},
	],
});

tester.run("shared-surfaces", ruleOf("shared-surfaces"), {
	valid: [
		{
			name: "the surface itself",
			filename: `${SRC}/components/entity-list.tsx`,
			code: 'import { DataList, useRecordTable } from "@geonosis/ui/data-table";',
		},
		{
			name: "the fields of a list",
			filename: `${SRC}/features/issues/issue-list.tsx`,
			code: 'import type { EntityFieldSpec } from "@geonosis/ui/data-table";',
		},
	],
	invalid: [
		{
			name: "a list of its own",
			filename: `${SRC}/features/issues/issue-list.tsx`,
			code: 'import { DataList, useRecordTable } from "@geonosis/ui/data-table";',
			errors: [{ message: /`EntityList`/ }],
		},
		...[
			'export { DataList } from "@geonosis/ui/data-table";',
			'export * from "@geonosis/ui/data-table";',
			'import * as table from "@geonosis/ui/data-table";',
		].map((code) => ({
			name: code,
			filename: `${SRC}/features/issues/issue-list.tsx`,
			code,
			errors: [{ message: /`EntityList`/ }],
		})),
		{
			name: "a page that it passes on",
			filename: `${SRC}/features/issues/embeds.ts`,
			code: 'export * from "@geonosis/ui/breadcrumb";',
			errors: [{ message: /`Page`/ }],
		},
		{
			name: "a page of its own",
			filename: `${SRC}/routes/_app/goals.index.tsx`,
			code: 'import { EntityListLayout } from "@geonosis/ui/patterns/entity-list-layout";',
			errors: [{ message: /`ListPage`/ }],
		},
		{
			name: "a button of its own for the next page",
			filename: `${SRC}/features/issues/history/issue-history.tsx`,
			code: 'import { LoadMoreButton } from "@geonosis/ui/components/load-more";',
			errors: [{ message: /`NextPage`/ }],
		},
	],
});
