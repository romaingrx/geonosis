import { changedValues } from "@geonosis/logic/forms";
import { describe, expect, it } from "vitest";

describe("changedValues", () => {
	it("keeps only the entries that differ", () => {
		expect(
			changedValues(
				{ title: "Beta", note: null, rating: 3 },
				{ title: "Alpha", note: null, rating: 3 },
			),
		).toEqual({ title: "Beta" });
	});

	it("treats a new but deeply equal array or object as unchanged", () => {
		const base = { tags: ["vip"], address: { city: "Liège" } };

		expect(
			changedValues({ tags: ["vip"], address: { city: "Liège" } }, base),
		).toEqual({});
	});

	it("returns the whole nested value when part of it changed", () => {
		expect(
			changedValues(
				{ address: { city: "Namur", postal_code: "5000" } },
				{ address: { city: "Liège", postal_code: "5000" } },
			),
		).toEqual({ address: { city: "Namur", postal_code: "5000" } });
	});

	it("keeps a value set back to null", () => {
		expect(changedValues({ note: null }, { note: "old" })).toEqual({
			note: null,
		});
	});

	it("sends every field of a group when one of them changed", () => {
		const groups = [["street", "place_id"]] as const;

		expect(
			changedValues(
				{ street: "Nieuwstraat", place_id: "p1", note: "a" },
				{ street: "Rue Neuve", place_id: "p1", note: "a" },
				groups,
			),
		).toEqual({ street: "Nieuwstraat", place_id: "p1" });
		expect(
			changedValues(
				{ street: "Rue Neuve", place_id: "p1", note: "b" },
				{ street: "Rue Neuve", place_id: "p1", note: "a" },
				groups,
			),
		).toEqual({ note: "b" });
	});
});
