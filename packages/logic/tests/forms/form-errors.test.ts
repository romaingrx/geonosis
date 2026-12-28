import { applyErrorToForm } from "@geonosis/logic/forms";
import { apiError } from "@geonosis/logic/testing";
import { describe, expect, it, vi } from "vitest";

const FIELDS = { invalid_title: "title" } as const;

describe("applyErrorToForm", () => {
	it("shows the message on the field of the code", () => {
		const setError = vi.fn();
		const error = apiError("invalid_title", "The title is blank.");
		expect(applyErrorToForm(error, { setError }, FIELDS)).toBe(true);
		expect(setError).toHaveBeenCalledExactlyOnceWith(
			"title",
			{ type: "invalid_title", message: "The title is blank." },
			{ shouldFocus: true },
		);
	});

	it.each([apiError("internal"), new Error("A bug")])(
		"leaves $message to the caller",
		(error) => {
			const setError = vi.fn();
			expect(applyErrorToForm(error, { setError }, FIELDS)).toBe(false);
			expect(setError).not.toHaveBeenCalled();
		},
	);
});
