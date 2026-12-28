import { requiredMaxLength } from "@geonosis/logic/forms";
import { describe, expect, it } from "vitest";
import { z } from "zod";

describe("requiredMaxLength", () => {
	it("gives the limit of the schema", () => {
		expect(requiredMaxLength(z.string().max(300), "the text")).toBe(300);
	});

	it("fails when the schema has no limit", () => {
		expect(() => requiredMaxLength(z.string(), "the text")).toThrow(
			/The schema of the text must limit its length/,
		);
	});
});
