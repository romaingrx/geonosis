import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { clientConfig } from "@geonosis/api/client-config";
import { createClient } from "@hey-api/openapi-ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PACKAGE = path.resolve(import.meta.dirname, "..");
const TSC = path.join(PACKAGE, "node_modules/.bin/tsc");

/** Type checks `use.ts`, a file that uses the generated client. */
async function typeErrors(folder: string, source: string): Promise<string[]> {
	await writeFile(path.join(folder, "use.ts"), source);
	try {
		await promisify(execFile)(TSC, ["--noEmit", "-p", folder]);
		return [];
	} catch (error) {
		if (
			error instanceof Error &&
			"stdout" in error &&
			typeof error.stdout === "string"
		) {
			return error.stdout.trim().split("\n");
		}
		throw error;
	}
}

describe("the generated client", () => {
	let folder: string;

	beforeAll(async () => {
		// Inside the package but not in `node_modules`, which `tsc` skips, so the client resolves `zod` and `msw`.
		folder = await mkdtemp(path.join(PACKAGE, "generated-"));
		await createClient({
			...clientConfig(
				path.join(import.meta.dirname, "fixtures/openapi.json"),
				path.join(folder, "client"),
			),
			logs: { level: "silent" },
		});
		await writeFile(
			path.join(folder, "tsconfig.json"),
			JSON.stringify({
				extends: "@geonosis/tsconfig/base",
				compilerOptions: { lib: ["ES2023", "DOM", "DOM.Iterable"] },
				include: ["."],
			}),
		);
	});

	afterAll(() => rm(folder, { recursive: true, force: true }));

	it("passes the type check", async () => {
		await expect(
			typeErrors(
				folder,
				`import type { Client } from "./client/client";
				import { createNote } from "./client/sdk.gen";
				import { operations } from "./client/contract.gen";
				import type { ContractOperation } from "@geonosis/api/testing";
				export const all: readonly ContractOperation[] = operations;
				export const call = (client: Client) =>
					createNote({ client, body: { title: "A note" } });`,
			),
		).resolves.toEqual([]);
	});

	it("refuses an unknown field", async () => {
		await expect(
			typeErrors(
				folder,
				`import type { Client } from "./client/client";
				import { createNote } from "./client/sdk.gen";
				export const call = (client: Client) =>
					createNote({ client, body: { title: "A note", colour: "red" } });`,
			),
		).resolves.toEqual([
			expect.stringMatching(/^.*use\.ts\(4,\d+\): error TS2353: .*'colour'/),
		]);
	});

	it("refuses a call without a client", async () => {
		const errors = await typeErrors(
			folder,
			`import { createNote } from "./client/sdk.gen";
			export const call = () => createNote({ body: { title: "A note" } });`,
		);
		expect(errors[0]).toMatch(/^.*use\.ts\(2,\d+\): error TS2345: /);
		expect(errors.join("\n")).toContain("'client' is missing");
	});

	it("gives the contract of each operation", async () => {
		const contract = await readFile(
			path.join(folder, "client/contract.gen.ts"),
			"utf8",
		);
		await expect(contract).toMatchFileSnapshot("fixtures/contract.gen.ts.snap");
	});
});
