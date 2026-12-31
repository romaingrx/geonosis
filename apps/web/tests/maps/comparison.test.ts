import type { MapDifference } from "@geonosis/logic/maps";
import { describe, expect, it } from "vitest";
import { comparePlan } from "../../src/features/maps/comparison";

const PART: MapDifference = { kind: "part_added", part: "delivery" };
const LINK: MapDifference = {
	kind: "link_added",
	from: "checkout",
	to: "delivery",
};
const LIBRARY: MapDifference = {
	kind: "library_added",
	part: "delivery",
	library: "date-fns",
};

const matches = (planned: MapDifference[], found: MapDifference[]) =>
	comparePlan(planned, found).map(({ difference, match }) => [
		difference.kind,
		match,
	]);

describe("the comparison of a plan with the code", () => {
	it("finds the same differences in another order", () => {
		expect(matches([PART, LINK], [LINK, PART])).toEqual([
			["link_added", "same"],
			["part_added", "same"],
		]);
	});

	it("puts what the code left out last", () => {
		expect(matches([PART, LINK], [LIBRARY, PART])).toEqual([
			["library_added", "unplanned"],
			["part_added", "same"],
			["link_added", "missing"],
		]);
	});
});
