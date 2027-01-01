// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseConfigFileTextToJson } from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

const UI = resolve(import.meta.dirname, "../..");
const ROOT = resolve(UI, "../..");

const WEB = join(ROOT, "apps/web");

function oxlint(cwd: string, ...args: string[]) {
	const bin = join(ROOT, "node_modules/.bin/oxlint");
	const { status, stdout, stderr, error } = spawnSync(bin, args, {
		cwd,
		encoding: "utf8",
	});
	if (error) throw error;
	return { status, output: stdout + stderr };
}

const ruleTable = z.record(z.string(), z.unknown());
const configSchema = z.object({
	rules: ruleTable,
	overrides: z.array(z.object({ rules: ruleTable })).default([]),
});

function ruleNames(config: unknown): Set<string> {
	const { rules, overrides } = configSchema.parse(config);
	const tables = [rules, ...overrides.map((override) => override.rules)];
	// oxlint prints a plugin such as `jsx-a11y` with an underscore.
	return new Set(
		tables.flatMap((table) =>
			Object.keys(table).map((rule) => rule.replaceAll("_", "-")),
		),
	);
}

function declaredRules(path: string): string[] {
	const parsed = parseConfigFileTextToJson(path, readFileSync(path, "utf8"));
	if (parsed.error) throw new Error(`${path} is not valid JSON.`);
	return [...ruleNames(parsed.config)];
}

const planted: string[] = [];

afterEach(() => {
	for (const folder of planted.splice(0)) rmSync(folder, { recursive: true });
});

/** Lints `code` as a new file in the folder `parent`, as `pnpm run lint` does. */
function lint(code: string, parent = "packages/ui/src/components/app-sheet") {
	const folder = mkdtempSync(join(ROOT, parent, "planted-"));
	planted.push(folder);
	writeFileSync(join(folder, "planted.tsx"), code);
	return oxlint(ROOT, "--type-aware", "--format=unix", folder);
}

describe("the oxlint config", () => {
	// oxlint drops a rule without an error when its plugin is not in `plugins`.
	it.each([UI, WEB])("runs each rule that it names in %s", (folder) => {
		const { output } = oxlint(folder, "--print-config");
		const resolved = ruleNames(JSON.parse(output));
		const declared = [
			...declaredRules(join(ROOT, ".oxlintrc.jsonc")),
			...declaredRules(join(folder, ".oxlintrc.jsonc")),
		];

		expect(declared.filter((rule) => !resolved.has(rule))).toEqual([]);
	});

	it.each([
		{
			mistake: "an import of request code",
			code: 'export { unwrapSdk } from "@geonosis/logic/clients/unwrap";\n',
			error: "must not import `@geonosis/logic`",
		},
		{
			mistake: "an import of the API client",
			code: 'export { client } from "@geonosis/api/client";\n',
			error: "must not import `@geonosis/api`",
		},
		{
			mistake: "a raw request",
			code: 'export const notes = fetch("/api/notes");\n',
			error: "data-layer(no-raw-fetch)",
		},
		{
			mistake: "a renamed effect",
			code: 'import { useEffect } from "react";\nexport const useRun = useEffect;\n',
			error: "effects(no-direct-effect)",
		},
		{
			mistake: "a raw effect",
			code: 'import { useEffect } from "react";\nexport function useTitle(title: string) {\n\tuseEffect(() => {\n\t\tdocument.title = title;\n\t}, [title]);\n}\n',
			error: "effects(no-direct-effect)",
		},
		{
			mistake: "a search of the page",
			code: 'export const panel = document.querySelector("[data-slot=panel]");\n',
			error: "dom(no-element-search)",
		},
		{
			mistake: "an unsafe type",
			code: "export const title: string = JSON.parse('\"a\"');\n",
			error: "typescript(no-unsafe-assignment)",
		},
		{
			mistake: "a cast that hides a type error",
			code: 'export const count = "a" as unknown as number;\n',
			error: "assertions(no-escape-assertion)",
		},
	])("refuses $mistake", ({ code, error }) => {
		expect(lint(code).output).toContain(error);
	});

	it.each([
		{
			mistake: "React in logic",
			parent: "packages/logic/src",
			code: 'export { useState } from "react";\n',
			error: "must not import `react`",
		},
		{
			mistake: "React in i18n",
			parent: "packages/i18n/src",
			code: 'export { useState } from "react";\n',
			error: "must not import `react`",
		},
		{
			mistake: "a feature in a shared component",
			parent: "apps/web/src/components",
			code: 'export { GoalWords } from "../../features/goals/goal-words";\n',
			error: "must not import `features`",
		},
		{
			mistake: "a file of another feature",
			parent: "apps/web/src/features/goals",
			code: 'export { drawMap } from "../../maps/drawing";\n',
			error: "only through its `embeds.ts`",
		},
		...[
			"alert-dialog",
			"context-menu",
			"dialog",
			"drawer",
			"dropdown-menu",
			"heading",
			"sheet",
		].map((name) => ({
			mistake: `the raw ${name} in a page`,
			parent: "apps/web/src/components",
			code: `export * from "@geonosis/ui/${name}";\n`,
			error: `'@geonosis/ui/${name}' import is restricted`,
		})),
		{
			mistake: "the API client as a prop",
			parent: "apps/web/src/components",
			code: 'import type { Client } from "@geonosis/api/client";\nexport const Part = ({ client }: { client: Client }) =>\n\tclient.getConfig().baseUrl;\n',
			error: "'Client' import from '@geonosis/api/client' is restricted",
		},
		...["msw", "msw/http"].map((name) => ({
			mistake: `a URL written by hand with ${name} in a test`,
			parent: "apps/web/tests",
			code: `export { http } from "${name}";\n`,
			error: `'http' import from '${name}' is restricted`,
		})),
	])("refuses $mistake", ({ parent, code, error }) => {
		expect(lint(code, parent).output).toContain(error);
	});

	it("accepts a clean file", () => {
		expect(lint('export const kind = "clean";\n').status).toBe(0);
	});
});
