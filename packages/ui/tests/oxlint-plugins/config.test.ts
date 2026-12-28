// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseConfigFileTextToJson } from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

const UI = resolve(import.meta.dirname, "../..");
const ROOT = resolve(UI, "../..");

function oxlint(...args: string[]) {
	const bin = join(ROOT, "node_modules/.bin/oxlint");
	const { status, stdout, stderr, error } = spawnSync(bin, args, {
		cwd: UI,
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

/** Lints `code` as a new source file of this package. */
function lint(code: string) {
	const folder = mkdtempSync(join(UI, "planted-"));
	planted.push(folder);
	writeFileSync(
		join(folder, "tsconfig.json"),
		'{ "extends": "../tsconfig.json", "include": ["."] }',
	);
	writeFileSync(join(folder, "planted.tsx"), code);
	return oxlint("--type-aware", "--format=unix", folder);
}

describe("the oxlint config", () => {
	// oxlint drops a rule without an error when its plugin is not in `plugins`.
	it("runs each rule that it names", () => {
		const resolved = ruleNames(JSON.parse(oxlint("--print-config").output));
		const declared = [
			...declaredRules(join(ROOT, ".oxlintrc.jsonc")),
			...declaredRules(join(UI, ".oxlintrc.jsonc")),
		];

		expect(declared.filter((rule) => !resolved.has(rule))).toEqual([]);
	});

	it.each([
		{
			mistake: "an import of request code",
			code: 'export { unwrapSdk } from "@geonosis/logic/clients/unwrap";\n',
			error: "'@geonosis/logic/clients/unwrap' import is restricted",
		},
		{
			mistake: "an import of the API client",
			code: 'export { client } from "@geonosis/api/client";\n',
			error: "'@geonosis/api/client' import is restricted",
		},
		{
			mistake: "a raw effect",
			code: 'import { useEffect } from "react";\nexport function useTitle(title: string) {\n\tuseEffect(() => {\n\t\tdocument.title = title;\n\t}, [title]);\n}\n',
			error: "effects(no-direct-effect)",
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

	it("accepts a clean file", () => {
		expect(lint('export const kind = "clean";\n').status).toBe(0);
	});
});
