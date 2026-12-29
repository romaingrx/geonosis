import {
	containsEveryWord,
	rankBySearch,
	type SearchText,
} from "@geonosis/ui/lib/command-filter";
import { describe, expect, it } from "vitest";

const labels = (items: ReadonlyArray<SearchText>, search: string) =>
	rankBySearch(items, search, (item) => item).map((r) => r.item.value);

describe("rankBySearch", () => {
	it("puts a prefix before a substring and a substring before letters in order", () => {
		const items = [
			{ value: "Change theme" },
			{ value: "Open themes" },
			{ value: "Theme settings" },
		];

		expect(labels(items, "them")).toEqual([
			"Theme settings",
			"Change theme",
			"Open themes",
		]);
		expect(labels([{ value: "Toggle header menu" }], "thm")).toEqual([
			"Toggle header menu",
		]);
	});

	it("puts a match on the label before the same match on a keyword", () => {
		const items = [
			{ value: "Copy URL", keywords: ["link"] },
			{ value: "Link project" },
		];

		expect(labels(items, "link")).toEqual(["Link project", "Copy URL"]);
	});

	it("ignores accents", () => {
		expect(labels([{ value: "Liège" }], "liege")).toEqual(["Liège"]);
	});

	it("finds a label with a curly apostrophe from a straight one", () => {
		expect(labels([{ value: "Copier l’ID" }], "l'id")).toEqual(["Copier l’ID"]);
		expect(containsEveryWord({ value: "Copier l’ID" }, ["l'id"])).toBe(true);
	});

	it("drops the items that do not match, and keeps the order for an empty search", () => {
		const items = [{ value: "Delete" }, { value: "Archive" }];

		expect(labels(items, "zz")).toEqual([]);
		expect(labels(items, "  ")).toEqual(["Delete", "Archive"]);
	});
});
