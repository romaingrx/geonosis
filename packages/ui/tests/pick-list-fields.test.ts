import { type ListFieldDef, pickListFields } from "@geonosis/ui/data-table";
import { describe, expect, it } from "vitest";

interface Row {
	name: string;
}

const LIST: ListFieldDef<Row> = { place: "meta", render: (row) => row.name };

const SPECS = [
	{ id: "title", list: { ...LIST, place: "title" } },
	{ id: "status", list: LIST },
	{ id: "notes" },
	{ id: "due_at", list: LIST },
] as const satisfies ReadonlyArray<{ id: string; list?: ListFieldDef<Row> }>;

describe("pickListFields", () => {
	it("keeps the order of the specs, not the order of the ids", () => {
		const fields = pickListFields(SPECS, new Set(["due_at", "title"]));
		expect(fields.map((field) => field.id)).toEqual(["title", "due_at"]);
	});

	it("throws and names each id without a list slot", () => {
		expect(() => pickListFields(SPECS, new Set(["notes", "nope"]))).toThrow(
			"No `list` slot for the fields: notes, nope.",
		);
	});
});
