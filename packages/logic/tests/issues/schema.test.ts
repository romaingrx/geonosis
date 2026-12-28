import { issueNumberSchema } from "@geonosis/logic/issues";
import { describe, expect, it } from "vitest";

describe("issueNumberSchema", () => {
	it("reads the number of an issue", () => {
		expect(issueNumberSchema.parse("12")).toBe(12);
	});

	it.each(["", "0", "-1", "01", "1.0", "1e0", " 1", "abc", "2147483648"])(
		"refuses %o",
		(value) => {
			expect(issueNumberSchema.safeParse(value).success).toBe(false);
		},
	);
});
