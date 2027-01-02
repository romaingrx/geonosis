import { sittingsOf, type VersionInfo } from "@geonosis/logic/documents";
import { expect, it } from "vitest";

const saved = (number: number, by: string, time: string): VersionInfo => ({
	number,
	by,
	at: `2026-12-29T${time}Z`,
});

it("groups what one person saved in one go", () => {
	const versions = [
		saved(6, "ada", "12:00:00"),
		saved(5, "ada", "11:30:00"),
		saved(4, "ada", "11:00:01"),
		saved(3, "bob", "11:00:00"),
		saved(2, "ada", "10:59:00"),
		saved(1, "ada", "10:30:00"),
	];
	const numbers = sittingsOf(versions).map((sitting) =>
		sitting.map(({ number }) => number),
	);
	expect(numbers).toEqual([[6], [5, 4], [3], [2, 1]]);
	expect(sittingsOf([])).toEqual([]);
});
