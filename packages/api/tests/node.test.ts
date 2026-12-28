import { setupMswServer } from "@geonosis/api/testing/node";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const server = setupMswServer({
	operations: [
		{
			path: "/api/notes",
			method: "GET",
			query: [],
			response: z.array(z.string()),
			errors: {},
		},
	],
	handlers: [http.get("*/api/notes", () => HttpResponse.json(["A note"]))],
});

const URL = "https://geonosis.test/api/notes";

describe("setupMswServer", () => {
	it("answers a request that follows the contract", async () => {
		const response = await fetch(URL);
		await expect(response.json()).resolves.toEqual(["A note"]);
	});

	it.fails("fails a test whose mocked response breaks the contract", async () => {
		server.use(http.get("*/api/notes", () => HttpResponse.json([1])));
		await fetch(URL);
	});

	it.fails("fails a test that sends a request with no handler", async () => {
		await fetch(`${URL}/1`).catch(() => undefined);
	});
});
