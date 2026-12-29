import { type ContractOperation, contractFaults } from "@geonosis/api/testing";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const note = z.strictObject({ number: z.int(), title: z.string() });

const OPERATIONS: ContractOperation[] = [
	{
		path: "/api/notes",
		method: "POST",
		query: [],
		body: ["title"],
		response: note,
		errors: { 409: z.object({ code: z.string() }) },
	},
	{
		path: "/api/notes/{number}",
		method: "GET",
		query: ["fields"],
		response: note,
		errors: {},
	},
	{ path: "/api/notes/latest", method: "GET", query: [], errors: {} },
];

const NOTE = { number: 1, title: "A note" };

function faults(
	method: string,
	path: string,
	{ body, response }: { body?: unknown; response: Response },
) {
	const request = new Request(`https://geonosis.test${path}`, {
		method,
		...(body === undefined
			? {}
			: {
					body: JSON.stringify(body),
					headers: { "content-type": "application/json" },
				}),
	});
	return contractFaults(OPERATIONS, request, response);
}

function errorFaults(status: number, body: unknown) {
	return faults("POST", "/api/notes", {
		body: { title: "A note" },
		response: Response.json(body, { status }),
	});
}

describe("contractFaults", () => {
	it("accepts an exchange that follows the contract", async () => {
		await expect(
			faults("POST", "/api/notes", {
				body: { title: "A note" },
				response: Response.json(NOTE, { status: 201 }),
			}),
		).resolves.toEqual([]);
	});

	it.each([
		["GET", "/api/other", "the schema publishes no path /api/other"],
		[
			"DELETE",
			"/api/notes/1",
			"the schema publishes no DELETE /api/notes/{number}",
		],
		[
			"GET",
			"/api/notes/1?page=2",
			'GET /api/notes/1: unknown query param "page"',
		],
	])("refuses %s %s", async (method, path, fault) => {
		await expect(
			faults(method, path, { response: Response.json(NOTE) }),
		).resolves.toEqual([fault]);
	});

	it("refuses a body key that the operation does not declare", async () => {
		await expect(
			faults("POST", "/api/notes", {
				body: { title: "A note", colour: "red" },
				response: Response.json(NOTE, { status: 201 }),
			}),
		).resolves.toEqual(['POST /api/notes: unknown body key "colour"']);
	});

	it("refuses a mocked response that the server cannot send", async () => {
		const found = await faults("GET", "/api/notes/1", {
			response: Response.json({ ...NOTE, colour: "red" }),
		});
		expect(found).toHaveLength(1);
		expect(found[0]).toContain("colour");
	});

	it("checks an error against the schema of its status", async () => {
		await expect(errorFaults(409, { code: "taken" })).resolves.toEqual([]);
		await expect(errorFaults(409, {})).resolves.toHaveLength(1);
		await expect(errorFaults(418, {})).resolves.toEqual([
			"POST /api/notes: the schema publishes no 418 error",
		]);
	});

	it("does not check an error body that is not JSON", async () => {
		await expect(
			faults("GET", "/api/notes/1", {
				response: new Response("<html>", { status: 502 }),
			}),
		).resolves.toEqual([]);
	});

	it("prefers a literal segment to a path param", async () => {
		await expect(
			faults("GET", "/api/notes/latest?fields=title", {
				response: Response.json(NOTE),
			}),
		).resolves.toEqual(['GET /api/notes/latest: unknown query param "fields"']);
	});
});
