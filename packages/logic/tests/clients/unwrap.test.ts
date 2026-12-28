import { createClient } from "@geonosis/api/client";
import { getIssue } from "@geonosis/api/sdk";
import { zGetIssueResponse } from "@geonosis/api/zod";
import {
	type SdkResult,
	toRequestResult,
	unwrapSdk,
} from "@geonosis/logic/clients";
import { ApiError, HttpError, NetworkError } from "@geonosis/logic/errors";
import { describe, expect, it } from "vitest";
import { z } from "zod";

function answer<TData>(
	status: number,
	body: { data?: TData; error?: unknown },
): Promise<SdkResult<TData, unknown>> {
	return Promise.resolve({
		data: body.data,
		error: body.error,
		response: new Response(null, { status }),
	});
}

const JSON_TYPE = { "content-type": "application/json" };

/** The real client, with *response* as the answer of the server. */
function getIssueFrom(response: Response) {
	const client = createClient({
		baseUrl: "http://geonosis.test",
		fetch: () => Promise.resolve(response),
	});
	return getIssue({ client, path: { number: 7 } });
}

const ISSUE = {
	number: 7,
	product: "poggle",
	title: "Draw the map",
	state: "build",
	owner: "ada",
	goal: null,
};

describe("unwrapSdk", () => {
	it("gives the data of a success, without the fields that the schema does not know", async () => {
		await expect(
			unwrapSdk(
				getIssueFrom(Response.json({ ...ISSUE, colour: "red" })),
				zGetIssueResponse,
			),
		).resolves.toEqual(ISSUE);
	});

	it.each([
		["an empty body", "", JSON_TYPE],
		["a length of zero", "", { ...JSON_TYPE, "content-length": "0" }],
		["the page of a proxy", "<html>", { "content-type": "text/html" }],
		["no content type", new Uint8Array([123, 125]), {}],
		["a missing field", '{"number":7,"title":"A"}', JSON_TYPE],
		["an unknown state", '{"number":7,"title":"A","state":"lost"}', JSON_TYPE],
	])("refuses a success with %s", async (_, body, headers) => {
		await expect(
			unwrapSdk(
				getIssueFrom(new Response(body, { headers })),
				zGetIssueResponse,
			),
		).rejects.toMatchObject({
			name: "HttpError",
			status: 200,
			cause: { name: "ZodError" },
		});
	});

	it("accepts an answer without a body only when the status allows it", async () => {
		await expect(
			unwrapSdk(answer(204, { data: null }), z.void()),
		).resolves.toBeUndefined();
		await expect(unwrapSdk(answer(200, {}), z.string())).rejects.toBeInstanceOf(
			HttpError,
		);
	});

	it("throws an ApiError for a declared body", async () => {
		const body = { code: "issue_not_found", message: "Gone." };
		const error: unknown = await unwrapSdk(
			answer(404, { error: body }),
			z.string(),
		).catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ status: 404, body, message: "Gone." });
	});

	it.each([
		"<!doctype html>",
		null,
		{ code: "unknown_code", message: "x" },
		{ code: "internal" },
	])("throws an HttpError for an undeclared body %o", async (body) => {
		await expect(
			unwrapSdk(answer(502, { error: body }), z.string()),
		).rejects.toMatchObject({ name: "HttpError", status: 502, body });
	});
});

describe("toRequestResult", () => {
	it("gives a NetworkError when the fetch rejects or gets no response", async () => {
		const cause = new TypeError("Failed to fetch");
		const calls = [
			Promise.reject(cause),
			Promise.resolve({ data: undefined, error: cause }),
		];
		for (const { error } of await Promise.all(
			calls.map((call) => toRequestResult(call, z.string())),
		)) {
			expect(error).toBeInstanceOf(NetworkError);
			expect(error).toMatchObject({ message: "Failed to fetch", cause });
		}
	});

	it.each([200, 500])(
		"gives a NetworkError when the connection breaks inside the body of a %i",
		async (status) => {
			const cause = new TypeError("terminated");
			const body = new ReadableStream({
				pull: (controller) => controller.error(cause),
			});
			const { error } = await toRequestResult(
				getIssueFrom(new Response(body, { status, headers: JSON_TYPE })),
				zGetIssueResponse,
			);
			expect(error).toBeInstanceOf(NetworkError);
			expect(error).toMatchObject({ cause });
		},
	);

	it("gives an HttpError for a whole body that is not JSON", async () => {
		const { error } = await toRequestResult(
			getIssueFrom(new Response("{", { headers: JSON_TYPE })),
			zGetIssueResponse,
		);
		expect(error).toBeInstanceOf(HttpError);
	});
});
