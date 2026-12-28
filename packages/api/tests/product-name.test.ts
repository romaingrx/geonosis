import { zProductName } from "@geonosis/api/zod";
import { describe, expect, it } from "vitest";

// The same examples as in crates/kernel/tests/it/products.rs.
describe("the pattern of a product name", () => {
	it.each(["poggle", "a", "shop-2", "a".repeat(60)])("accepts %j", (name) => {
		expect(zProductName.safeParse(name).success).toBe(true);
	});

	it.each(["", "Shop", "a b", "../a", "-a", "a-", "a--b", "é", "a".repeat(61)])(
		"refuses %j",
		(name) => {
			expect(zProductName.safeParse(name).success).toBe(false);
		},
	);
});
