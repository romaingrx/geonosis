import {
	type SdkResult,
	toRequestResult,
	unwrapSdk,
} from "@geonosis/logic/clients";
import { ApiError, HttpError, NetworkError } from "@geonosis/logic/errors";
import { describe, expect, it } from "vitest";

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

describe("unwrapSdk", () => {
	it("gives the data of a success", async () => {
		await expect(
			unwrapSdk(answer(200, { data: { id: "run_1" } })),
		).resolves.toEqual({ id: "run_1" });
	});

	it("accepts an answer without a body only when the status allows it", async () => {
		await expect(unwrapSdk(answer(204, {}))).resolves.toBeUndefined();
		await expect(unwrapSdk(answer(200, {}))).rejects.toBeInstanceOf(HttpError);
	});

	it("throws an ApiError for a declared body", async () => {
		const body = { code: "issue_not_found", message: "Gone." };
		const error: unknown = await unwrapSdk(answer(404, { error: body })).catch(
			(thrown: unknown) => thrown,
		);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ status: 404, body, message: "Gone." });
	});

	it.each([
		"<!doctype html>",
		null,
		{ code: "unknown_code", message: "x" },
		{ code: "internal" },
	])("throws an HttpError for an undeclared body %o", async (body) => {
		await expect(unwrapSdk(answer(502, { error: body }))).rejects.toMatchObject(
			{ name: "HttpError", status: 502, body },
		);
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
			calls.map((call) => toRequestResult(call)),
		)) {
			expect(error).toBeInstanceOf(NetworkError);
			expect(error).toMatchObject({ message: "Failed to fetch", cause });
		}
	});
});
