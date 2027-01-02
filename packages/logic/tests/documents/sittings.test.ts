import {
	sittingsOf,
	type VersionInfo,
	versionBefore,
} from "@geonosis/logic/documents";
import { expect, it } from "vitest";

const saved = (number: number, by: string, time: string): VersionInfo => ({
	number,
	by,
	at: `2026-12-29T${time}Z`,
});

const versions = [
	saved(6, "ada", "12:00:00"),
	saved(5, "ada", "11:30:00"),
	saved(4, "ada", "11:00:01"),
	saved(3, "bob", "11:00:00"),
	saved(2, "ada", "10:59:00"),
	saved(1, "ada", "10:30:00"),
];

it("groups what one person saved in one go", () => {
	const numbers = sittingsOf(versions).map((sitting) =>
		sitting.map(({ number }) => number),
	);
	expect(numbers).toEqual([[6], [5, 4], [3], [2, 1]]);
	expect(sittingsOf([])).toEqual([]);
});

it.each([
	[6, 5],
	[5, 3],
	[4, 3],
	[3, 2],
	// Nobody wrote before the first sitting.
	[2, 1],
	[1, undefined],
	[9, undefined],
])("starts the changes of version %i from version %s", (number, before) => {
	expect(versionBefore(versions, number)).toBe(before);
});
