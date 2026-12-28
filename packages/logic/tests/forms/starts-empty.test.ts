import { startsEmpty } from "@geonosis/logic/forms";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const schema = startsEmpty(z.string().min(1));

describe("startsEmpty", () => {
	it("refuses null with one issue on the null input", () => {
		const result = schema.safeParse(null, { reportInput: true });

		expect(result.error?.issues).toEqual([
			expect.objectContaining({ code: "custom", input: null, path: [] }),
		]);
	});

	it("gives the message of the field", () => {
		const result = startsEmpty(z.string(), () => "Select an office.").safeParse(
			null,
		);

		expect(result.error?.issues[0]?.message).toBe("Select an office.");
	});

	it("gives the value that the inner schema accepts", () => {
		expect(schema.parse("off_1")).toBe("off_1");
	});

	it("keeps the checks of the inner schema", () => {
		expect(schema.safeParse("").success).toBe(false);
	});
});
