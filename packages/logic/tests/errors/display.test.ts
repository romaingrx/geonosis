import {
	displayableErrorText,
	HttpError,
	NetworkError,
	toDisplayableError,
} from "@geonosis/logic/errors";
import { apiError, validationError } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";

describe("toDisplayableError", () => {
	it.each([
		["not_found_error", "warning"],
		["conflict_error", "warning"],
		["permission_error", "error"],
	] as const)("shows the server message of a %s", (type, severity) => {
		expect(toDisplayableError(apiError(type, "The reason."))).toMatchObject({
			title: "The reason.",
			severity,
			retryable: false,
		});
	});

	it.each([
		"server_error",
		"external_service_error",
		"service_unavailable_error",
	] as const)("keeps the message of a %s in the detail only", (type) => {
		const error = apiError(type, "secret at line 42");
		const { detail, ...shown } = toDisplayableError(error);
		expect(JSON.stringify(shown)).not.toContain("secret");
		expect(shown.retryable).toBe(true);
		expect(detail).toEqual({
			type,
			code: type,
			status: error.status,
			cause: error,
		});
	});

	it("asks to sign in again when the session ended", () => {
		expect(
			displayableErrorText(apiError("authentication_error", "No token.")),
		).toBe("Your session ended. Sign in again to continue.");
	});

	it("shows the issue of the one field that the request wrote", () => {
		const error = validationError([
			{ code: "invalid", param: "title", message: "Too long." },
			{ code: "invalid", param: "labels.4", message: "Unknown label." },
		]);
		const title = (field?: string) =>
			toDisplayableError(error, { field }).title;
		expect(title("title")).toBe("Too long.");
		expect(title("labels")).toBe("Unknown label.");
		expect(title("label")).toBe("Check your input.");
		expect(title()).toBe("Check your input.");
	});

	it("says that the network failed", () => {
		expect(toDisplayableError(new NetworkError("Failed"))).toMatchObject({
			title: "The server did not answer.",
			severity: "warning",
			retryable: true,
		});
	});

	it.each([
		[new HttpError(502, "<html>"), "Request failed (HTTP 502)."],
		[new Error("The reason."), "The reason."],
		["a thrown string", undefined],
	])("gives the fallback title to %s", (error, description) => {
		const display = toDisplayableError(error, {
			fallbackTitle: "Couldn't save.",
		});
		expect(display.title).toBe("Couldn't save.");
		expect(display.description).toBe(description);
	});

	it("lets a feature replace a part of the copy", () => {
		const error = apiError("not_found_error", "Gone.");
		const title = (overrides: () => { title: string } | null) =>
			toDisplayableError(error, { overrides }).title;
		expect(title(() => ({ title: "The run is gone." }))).toBe(
			"The run is gone.",
		);
		expect(title(() => null)).toBe("Gone.");
	});
});
