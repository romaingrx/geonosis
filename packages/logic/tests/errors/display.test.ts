import {
	displayableErrorText,
	HttpError,
	NetworkError,
	toDisplayableError,
} from "@geonosis/logic/errors";
import { apiError } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";

describe("toDisplayableError", () => {
	it("shows the server message of a missing record", () => {
		expect(
			toDisplayableError(apiError("issue_not_found", "Issue 7 is gone.")),
		).toMatchObject({
			title: "Issue 7 is gone.",
			severity: "warning",
			retryable: false,
		});
	});

	it("shows the server message of a wrong input", () => {
		expect(
			displayableErrorText(apiError("invalid_title", "The title is blank.")),
		).toBe("Check your input. The title is blank.");
	});

	it("keeps the message of a server failure in the detail only", () => {
		const error = apiError("internal", "secret at line 42");
		const { detail, ...shown } = toDisplayableError(error);
		expect(JSON.stringify(shown)).not.toContain("secret");
		expect(shown.retryable).toBe(true);
		expect(detail).toEqual({ code: "internal", status: 500, cause: error });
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
		const error = apiError("issue_not_found", "Gone.");
		const title = (overrides: () => { title: string } | null) =>
			toDisplayableError(error, { overrides }).title;
		expect(title(() => ({ title: "The run is gone." }))).toBe(
			"The run is gone.",
		);
		expect(title(() => null)).toBe("Gone.");
	});
});
