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

const VALIDATION = {
	type: "validation_error",
	code: "invalid",
	message: "Validation failed.",
};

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

	it.each([
		{ type: "not_found_error", code: "not_found", message: "Gone." },
		{ ...VALIDATION, errors: [] },
		{
			...VALIDATION,
			errors: [{ code: "blank", message: "Name it.", param: "title" }],
		},
	])("throws an ApiError for a declared body %o", async (body) => {
		const error: unknown = await unwrapSdk(answer(400, { error: body })).catch(
			(thrown: unknown) => thrown,
		);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ status: 400, body, message: body.message });
	});

	it.each([
		"<!doctype html>",
		null,
		{ type: "unknown_error", code: "x", message: "x" },
		{ type: "toString", code: "x", message: "x" },
		{ type: "conflict_error", code: "x" },
		VALIDATION,
		{ ...VALIDATION, errors: [null] },
		{ ...VALIDATION, errors: [{ code: "blank" }] },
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
